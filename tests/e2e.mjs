// Headless-Browsertest (Playwright). Aufruf: PW_PATH=/pfad/mit/node_modules/ node tests/e2e.mjs [baseUrl]
import { createRequire } from 'node:module';
const require = createRequire((process.env.PW_PATH || '/tmp/pw/') + 'x.js');
const { chromium } = require('playwright-core');
const base = process.argv[2] || 'http://localhost:8080/';
const out = process.env.SHOTS || '/workspace/apps/zinskurven-lab-screens';
const errors = []; let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'de-DE', colorScheme: 'light' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|blocked by CORS policy/.test(m.text())) errors.push('console: ' + m.text()); });
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForSelector('#attrTable tbody tr', { state: 'attached' });
const status = await page.textContent('#statusText');
console.log('Status:', status);
ok(/Live|Gebündelte|Offline/.test(status), 'Statuszeile gesetzt');
ok((await page.locator('#bucketBody tr').count()) === 11, '11 Buckets im Beispiel');
await page.screenshot({ path: out + '/01-sensitivitaeten.png', fullPage: true });

// Zahlen prüfen gegen Kern
const chk = await page.evaluate(() => { const R = window.__zkl.compute(); const c = window.__zkl.core; return { total: c.sum(R.attr, (x) => x.total), manual: R.rows.reduce((s, r, i) => s + r.kr01 * R.d[i] + 0.5 * r.gamma * R.d[i] ** 2, 0), worst: R.ev.worst.id, latest: R.latest, cmp: R.cmp, r10: c.svensson(R.pNow, 10) }; });
console.log(JSON.stringify(chk));
ok(Math.abs(chk.total - chk.manual) < 1e-6, 'P&L-Summe = Σ KR01·Δr + ½ΓΔr²');

await page.click('#tab-kurve');
await page.waitForSelector('#chCurve svg');
ok(await page.locator('#chCurve svg path').count() >= 2, 'Kurvendiagramm gezeichnet');
ok(await page.locator('#chPnl svg rect').count() >= 12, 'Wasserfall gezeichnet');
const kpi = await page.textContent('#kpis');
ok(/P&L/.test(kpi), 'KPIs vorhanden');
await page.screenshot({ path: out + '/02-kurve-pnl.png', fullPage: true });
await page.selectOption('#cmpMode', 'YTD'); await page.waitForTimeout(300);
const info = await page.textContent('#cmpInfo'); console.log('YTD:', info);
ok(/31\.12\.2025/.test(info) || /30\.12\.2025/.test(info), 'YTD-Vergleichsdatum = Jahresende Vorjahr');

await page.click('#tab-szenarien');
await page.waitForSelector('#scenTable tbody tr');
ok((await page.locator('#scenTable tbody tr').count()) === 7, '6 EBA-Szenarien + 1 eigenes');
await page.waitForTimeout(100);
await page.screenshot({ path: out + '/03-szenarien.png', fullPage: true });
await page.click('#scenTable tr[data-scen=steepener]'); await page.waitForTimeout(300);
ok((await page.textContent('#selTitle')).includes('Steepener'), 'Szenario-Auswahl');
// Eigenes Szenario
await page.fill('#cuPar', '75'); await page.click('#cuApplyPar'); await page.waitForTimeout(300);
const cu = await page.evaluate(() => window.__zkl.compute().ev.scenarios.find((s) => s.id === 'custom').shocks);
ok(cu.every((x) => x === 75), 'Eigener Parallelschock 75 bp auf alle Buckets');

// Paste aus Excel
await page.click('#tab-portfolio');
await page.click('#btnPasteToggle');
await page.fill('#pasteArea', 'Laufzeit\tKR01\tGamma\n1Y\t-1.000\t0\n5Y\t-2.500,5\t1,5\n10Y\t3000\t0\n');
await page.click('#btnPasteApply'); await page.waitForTimeout(400);
const rows = await page.evaluate(() => window.__zkl.state.rows);
ok(rows.length === 3 && rows[1].kr01 === -2500.5 && rows[1].gamma === 1.5, 'Excel-Paste: dt. Zahlenformat korrekt geparst');
await page.screenshot({ path: out + '/04-paste-import.png', fullPage: true });

// Speichern / Laden / Export
await page.fill('#pfName', 'Test-PF'); await page.click('#btnSave');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExportJson')]);
const path = await dl.path(); const fs = await import('node:fs'); const json = JSON.parse(fs.readFileSync(path, 'utf8'));
ok(json.format === 'zinskurven-lab/portfolio' && json.buckets.length === 3, 'JSON-Export');
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btnExportCsv')]);
const csv = fs.readFileSync(await dl2.path(), 'utf8'); ok(csv.includes('Laufzeit;KR01_EUR_je_bp'), 'CSV-Export');
await page.click('#btnSample'); await page.waitForTimeout(200);
ok((await page.locator('#bucketBody tr').count()) === 11, 'Beispiel erneut geladen');
await page.selectOption('#pfList', 'Test-PF'); await page.click('#btnLoad'); await page.waitForTimeout(300);
ok((await page.locator('#bucketBody tr').count()) === 3, 'Gespeichertes Portfolio geladen');
await page.setInputFiles('#fileImport', path); await page.waitForTimeout(300);
ok((await page.locator('#bucketBody tr').count()) === 3, 'JSON-Import');
await page.click('#btnSample');

// ---- Neue Reiter: CSRBB, ΔEVE/ΔNII, Backtest, Guide ----
await page.waitForTimeout(3400);
await page.click('#tab-csrbb'); await page.waitForSelector('#csTable tbody tr');
ok((await page.locator('#csTable tbody tr').count()) >= 14, 'CSRBB: Positionen + Zwischensummen');
ok(/Beispieldaten/.test(await page.textContent('#p-csrbb .notice')), 'CSRBB: Beispieldaten gekennzeichnet');
await page.fill('#p-csrbb [data-guess]', '-10'); await page.click('#p-csrbb [data-reveal]'); await page.waitForTimeout(200);
ok(/Vorzeichen richtig|Vorzeichen falsch/.test(await page.textContent('#p-csrbb [data-result]')), 'CSRBB: Schätzen-vor-Aufdecken');
await page.screenshot({ path: out + '/10-csrbb.png', fullPage: true });
await page.click('#tab-eve'); await page.waitForSelector('#evTable tbody tr');
ok((await page.locator('#evTable tbody tr').count()) === 6, 'ΔEVE: sechs Szenarien');
const evx = await page.evaluate(() => document.getElementById('evPill').textContent);
console.log('SOT:', evx);
ok(/SOT|Ausreißer/.test(evx), 'SOT-Anzeige');
await page.fill('#evT1', '60'); await page.dispatchEvent('#evT1', 'change'); await page.waitForTimeout(200);
ok(/Ausreißer/.test(await page.textContent('#evPill')), 'SOT kippt bei Tier 1 = 60');
await page.fill('#evT1', '150'); await page.dispatchEvent('#evT1', 'change');
await page.fill('#p-eve [data-guess]', '-20'); await page.click('#p-eve [data-reveal]'); await page.waitForTimeout(200);
await page.screenshot({ path: out + '/11-eve-nii-sot.png', fullPage: true });
await page.click('#tab-backtest'); await page.waitForSelector('#btTable tbody tr'); await page.waitForTimeout(300);
ok((await page.locator('#btTable tbody tr').count()) === 4, 'Backtest: vier Modelle');
ok(await page.locator('#btChart svg path').count() >= 4, 'Backtest: Diagramm');
await page.screenshot({ path: out + '/12-backtest.png', fullPage: true });
await page.click('#tab-guide'); await page.waitForSelector('#guideBody h2'); await page.waitForTimeout(300);
ok((await page.locator('#guideBody details').count()) >= 12, 'Guide: Übungen mit Lösungen');
ok((await page.locator('#guideBody .katex').count()) > 3, 'Guide: Formeln gerendert');
await page.screenshot({ path: out + '/13-guide.png', fullPage: false });
await page.click('#evToKr', { timeout: 500 }).catch(() => {});
await page.click('#tab-eve'); await page.click('#evToKr'); await page.waitForTimeout(400);
ok((await page.evaluate(() => window.__zkl.state.rows.length)) === 11, 'EVE-KR01 in Sensitivitäten übernommen');
await page.click('#btnSample');

// Lernmodus
await page.check('#learnToggle');
await page.click('#tab-lernen');
await page.waitForSelector('#p-lernen .katex');
ok((await page.locator('#p-lernen .katex').count()) > 5, 'KaTeX-Formeln gerendert (' + (await page.locator('.katex').count()) + ')');
await page.fill('#labShock', '200'); await page.waitForTimeout(3600);
await page.screenshot({ path: out + '/05-lernmodus.png', fullPage: true });

// Dunkelmodus
await page.click('#btnTheme');
await page.click('#tab-kurve'); await page.waitForTimeout(3500);
await page.screenshot({ path: out + '/06-dark-kurve.png', fullPage: true });
await page.click('#tab-szenarien'); await page.waitForTimeout(300);
await page.screenshot({ path: out + '/07-dark-szenarien.png', fullPage: true });

// Mobil
const m = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, colorScheme: 'light' });
const mp = await m.newPage(); await mp.goto(base, { waitUntil: 'networkidle' }); await mp.waitForSelector('#bucketBody tr');
await mp.click('#tab-kurve'); await mp.waitForTimeout(400);
const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
ok(ov <= 2, 'Mobil: kein horizontaler Seiten-Overflow (' + ov + ')');
await mp.screenshot({ path: out + '/08-mobil-kurve.png', fullPage: true });
await mp.click('#tab-eve'); await mp.waitForTimeout(400);
const ov2 = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
ok(ov2 <= 2, 'Mobil ΔEVE: kein Seiten-Overflow (' + ov2 + ')');
await mp.screenshot({ path: out + '/14-mobil-eve.png', fullPage: true });

// Offline: ECB blockieren + Seite offline -> Fallback
const off = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'de-DE' });
const op = await off.newPage();
await op.goto(base, { waitUntil: 'networkidle' }); await op.waitForTimeout(800); // SW + Cache füllen
await off.route('**/data-api.ecb.europa.eu/**', (r) => r.abort());
await op.reload({ waitUntil: 'networkidle' }); await op.waitForSelector('#attrTable tbody tr', { state: 'attached' });
const st = await op.textContent('#statusText'); console.log('Offline-Status:', st);
ok(/Gebündelte|Offline/.test(st), 'ECB blockiert → Fallback-Kurve aktiv');
await op.click('#tab-kurve'); await op.screenshot({ path: out + '/09-offline-fallback.png', fullPage: false });
await off.setOffline(true); await op.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
await op.waitForSelector('#attrTable tbody tr', { state: 'attached', timeout: 8000 }).then(() => ok(true, 'Komplett offline (Service Worker) startet App'), () => ok(false, 'Komplett offline startet nicht'));

ok(errors.length === 0, 'Keine JS-Fehler' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} FEHLER` : '\nAlle E2E-Prüfungen bestanden');
process.exit(fails ? 1 : 0);
