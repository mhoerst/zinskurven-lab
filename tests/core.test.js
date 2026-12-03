import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../src/core.js';

const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} erwartet ${b}, erhalten ${a}`);
const E1 = Math.exp(-1);

test('parseTenor', () => {
  near(C.parseTenor('3M'), 0.25);
  near(C.parseTenor('18m'), 1.5);
  near(C.parseTenor('2Y'), 2);
  near(C.parseTenor('30J'), 30);
  near(C.parseTenor('0,5Y'), 0.5);
  near(C.parseTenor('7'), 7);
  near(C.parseTenor('1W'), 7 / 365);
  assert.equal(C.parseTenor('abc'), null);
  assert.equal(C.parseTenor('0Y'), null);
  assert.equal(C.parseTenor(''), null);
});

test('parseNumber (de/en, Minus, Tausender)', () => {
  assert.equal(C.parseNumber('-1.234,56'), -1234.56);
  assert.equal(C.parseNumber('1,234.56'), 1234.56);
  assert.equal(C.parseNumber('−1200'), -1200);
  assert.equal(C.parseNumber('1.200'), 1200);
  assert.equal(C.parseNumber('1.200.000'), 1200000);
  assert.equal(C.parseNumber('12,5'), 12.5);
  assert.equal(C.parseNumber('12.5'), 12.5);
  assert.equal(C.parseNumber('(500)'), -500);
  assert.equal(C.parseNumber('1 234 €'), 1234);
  assert.ok(Number.isNaN(C.parseNumber('abc')));
  assert.ok(Number.isNaN(C.parseNumber('')));
});

test('parseBucketText: Excel (Tab), CSV (;), CSV (,), Kopfzeile wird übersprungen', () => {
  const tab = 'Laufzeit\tKR01\tGamma\n3M\t1.200\t0\n5Y\t-14.500,5\t5,5\n';
  const r = C.parseBucketText(tab);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { label: '3M', kr01: 1200, gamma: 0 });
  assert.deepEqual(r.rows[1], { label: '5Y', kr01: -14500.5, gamma: 5.5 });
  assert.equal(r.skipped.length, 1);
  const semi = C.parseBucketText('1Y;-2500;1\n2Y;-6200,25\n');
  assert.equal(semi.rows[1].kr01, -6200.25);
  const comma = C.parseBucketText('10Y,-16000\n15Y, -4200');
  assert.equal(comma.rows.length, 2);
  assert.equal(comma.rows[1].kr01, -4200);
  const ws = C.parseBucketText('3M -100\n6M -200');
  assert.equal(ws.rows.length, 2);
});

test('toCsv / parseBucketText Roundtrip', () => {
  const rows = [{ label: '3M', kr01: 1200.5, gamma: 0 }, { label: '10Y', kr01: -16000, gamma: 15.25 }];
  const back = C.parseBucketText(C.toCsv(rows)).rows;
  assert.deepEqual(back, rows);
});

test('Svensson: handgerechnete Werte', () => {
  // β0=2, β1=-1, τ1=1, m=1: f1 = 1-e^-1 = 0.6321205588 -> y = 1.3678794412
  const base = { BETA0: 2, BETA1: 0, BETA2: 0, BETA3: 0, TAU1: 1, TAU2: 2 };
  near(C.svensson({ ...base, BETA1: -1 }, 1), 2 - (1 - E1), 1e-12);
  near(C.svensson({ ...base, BETA1: -1 }, 1), 1.3678794412, 1e-9);
  // β2=1, m=τ1: f2 = (1-e^-1) - e^-1 = 0.2642411177
  near(C.svensson({ ...base, BETA0: 0, BETA2: 1 }, 1), 0.2642411177, 1e-9);
  // β3=1, m=τ2=2: gleicher Faktor
  near(C.svensson({ ...base, BETA0: 0, BETA3: 1 }, 2), 0.2642411177, 1e-9);
  // Nur β0 -> flache Kurve
  near(C.svensson({ ...base, BETA0: 3.3 }, 17), 3.3, 1e-12);
  // m→0: y → β0+β1
  near(C.svensson({ ...base, BETA1: -1 }, 1e-9), 1, 1e-6);
});

const data = JSON.parse(readFileSync(new URL('../data/curve.json', import.meta.url)));
test('Svensson vs. EZB-Veröffentlichung (SR_10Y am 2026-12-02 = 3,3477785347 %)', () => {
  const p = C.paramsAt(data, '2026-12-02');
  assert.ok(p, 'Parameter für 2026-12-02 vorhanden');
  near(C.svensson(p, 10), 3.3477785347, 2e-6);
});
test('Svensson vs. EZB-Veröffentlichung (SR_10Y am 2026-12-01 = 3,3454382362 %)', () => {
  near(C.svensson(C.paramsAt(data, '2026-12-01'), 10), 3.3454382362, 2e-6);
});

test('Datenformat valide, Daten aufsteigend', () => {
  assert.ok(C.validateCurveData(data));
  const d = data.dates;
  for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1]);
});

test('Vergleichsdaten', () => {
  const dates = ['2025-12-30', '2025-12-31', '2026-01-02', '2026-02-27', '2026-03-02', '2026-03-31', '2026-04-01'];
  assert.equal(C.comparisonDate(dates, '2026-04-01', '1D'), '2026-03-31');
  assert.equal(C.comparisonDate(dates, '2026-04-01', 'YTD'), '2025-12-31');
  assert.equal(C.comparisonDate(dates, '2026-04-01', '1M'), '2026-02-27'); // 01.03. ist Sonntag -> letzter Handelstag davor
  assert.equal(C.comparisonDate(dates, '2026-04-01', '1W'), '2026-03-02'); // 25.03. -> letztes vorhandenes Datum davor
  assert.equal(C.comparisonDate(dates, '2026-04-01', '2026-02-28'), '2026-02-27');
  assert.equal(C.comparisonDate(dates, '2026-04-01', '2020-01-01'), null);
});

test('P&L = Σ KR01·Δr (Hand: −1000·10 + 500·(−20) = −20000)', () => {
  const rows = [{ label: '1Y', kr01: -1000, gamma: 0 }, { label: '2Y', kr01: 500, gamma: 0 }];
  const b = C.pnlBuckets(rows, [10, -20]);
  assert.equal(b[0].total, -10000);
  assert.equal(b[1].total, -10000);
  assert.equal(C.sum(b, (x) => x.total), -20000);
});

test('Konvexität: ½·Γ·Δ² (Hand: ½·2·10² + ½·4·20² = 100 + 800 = 900)', () => {
  const rows = [{ label: '1Y', kr01: -1000, gamma: 2 }, { label: '2Y', kr01: 500, gamma: 4 }];
  const b = C.pnlBuckets(rows, [10, -20], true);
  assert.equal(C.sum(b, (x) => x.convexity), 900);
  assert.equal(C.sum(b, (x) => x.total), -20000 + 900);
  const lin = C.pnlBuckets(rows, [10, -20], false);
  assert.equal(C.sum(lin, (x) => x.total), -20000);
});

test('Linearisierung vs. exakt: Nullkuponanleihe 10Y, Handwert', () => {
  // PV = N·e^{-yT}; N=1e6, y=3 %, T=10; dPV/dy = −T·PV, KR01 = −T·PV·1e-4
  const N = 1e6, T = 10, y = 0.03;
  const pv = N * Math.exp(-y * T);
  const kr01 = -T * pv * 1e-4;
  const gamma = T * T * pv * 1e-8; // d²PV/dy² · (1e-4)²
  near(pv, 740818.2206817, 1e-6);
  near(kr01, -740.8182206817, 1e-6);
  const exact = N * Math.exp(-(y + 0.01) * T) - pv; // +100 bp
  const lin = kr01 * 100;
  const quad = lin + 0.5 * gamma * 100 * 100;
  near(lin, -74081.82206817, 1e-4);
  near(gamma, 0.7408182206817, 1e-9);
  // Fehler der quadratischen Näherung ist deutlich kleiner als der der linearen
  assert.ok(Math.abs(exact - quad) < Math.abs(exact - lin) / 5);
  near(exact, -70498.175, 0.01); // 1e6·e^-0,4 − PV
});

test('EBA/CDR-Schocks EUR (200/250/100)', () => {
  near(C.EUR_SHOCK.parallel, 200); near(C.EUR_SHOCK.short, 250); near(C.EUR_SHOCK.long, 100);
  near(C.irrbbShock('parallel_up', 7), 200);
  near(C.irrbbShock('parallel_down', 7), -200);
  // t = 0: kurz 250, lang 0
  near(C.irrbbShock('short_up', 0), 250);
  near(C.irrbbShock('short_down', 0), -250);
  near(C.irrbbShock('steepener', 0), -0.65 * 250); // −162,5
  near(C.irrbbShock('flattener', 0), 0.8 * 250);   // +200
  // t = 4: e^-1 = 0,36787944; kurz 91,969860, lang 63,212056
  near(C.irrbbShock('short_up', 4), 91.96986029, 1e-6);
  near(C.irrbbShock('short_down', 4), -91.96986029, 1e-6);
  near(C.irrbbShock('steepener', 4), -2.88955891, 1e-6); // −59,78040919 + 56,89085029
  near(C.irrbbShock('flattener', 4), 35.64865471, 1e-6); // 73,57588823 − 37,92723353
  // t → ∞: kurz 0, lang 100
  near(C.irrbbShock('steepener', 1e6), 90, 1e-9);
  near(C.irrbbShock('flattener', 1e6), -60, 1e-9);
  near(C.irrbbShock('short_up', 1e6), 0, 1e-9);
});

test('Post-Schock-Floor: −1,5 % bei t=0, +3 bp/Jahr, 0 ab 50 Jahren', () => {
  near(C.postShockFloor(0), -1.5);
  near(C.postShockFloor(10), -1.2);
  near(C.postShockFloor(30), -0.6);
  near(C.postShockFloor(50), 0);
  near(C.postShockFloor(80), 0);
});

test('effectiveShocks: Floor greift / greift nicht / beobachteter Zins darunter', () => {
  // t=1: Floor −1,47 %. Zins 0,5 %, Schock −250 bp -> −2,0 % < Floor -> effektiv −1,47 −0,5 = −1,97 % = −197 bp
  const e = C.effectiveShocks([-250], [1], [0.5], true);
  near(e[0], -197, 1e-9);
  // Floor greift nicht
  near(C.effectiveShocks([-100], [1], [2.0], true)[0], -100, 1e-9);
  // ohne Floor
  near(C.effectiveShocks([-250], [1], [0.5], false)[0], -250, 1e-9);
  // Beobachteter Zins (−2 %) unter Floor (−1,47 %): der niedrigere gilt (Art. 2 Abs. 7) -> kein weiterer Rückgang, Anstieg bleibt
  near(C.effectiveShocks([-10], [1], [-2.0], true)[0], 0, 1e-9);
  near(C.effectiveShocks([10], [1], [-2.0], true)[0], 10, 1e-9);
});

test('evaluateScenarios: Gesamtsumme, schlechtester Fall (Hand)', () => {
  // Nur ein Bucket 5Y, KR01 = −1000 EUR/bp, kein Gamma, hohe Zinsen -> Floor irrelevant
  const rows = [{ label: '5Y', kr01: -1000, gamma: 0 }];
  const years = [5], r = [3];
  const res = C.evaluateScenarios(rows, years, r, {});
  const by = Object.fromEntries(res.scenarios.map((s) => [s.id, s.total]));
  near(by.parallel_up, -200000);
  near(by.parallel_down, 200000);
  near(by.short_up, -1000 * 250 * Math.exp(-1.25), 1e-6);
  assert.equal(res.worst.id, 'parallel_up');
  // gegenteiliges Vorzeichen: Liability -> Abwärtsschock schlecht
  const res2 = C.evaluateScenarios([{ label: '5Y', kr01: 1000, gamma: 0 }], years, r, {});
  assert.equal(res2.worst.id, 'parallel_down');
  near(res2.worst.total, -200000);
});

test('evaluateScenarios mit Benutzerschock, Gamma und Extra-Szenario', () => {
  const rows = [{ label: '1Y', kr01: -100, gamma: 1 }, { label: '10Y', kr01: -300, gamma: 2 }];
  const res = C.evaluateScenarios(rows, [1, 10], [3, 3], { custom: { name: 'X', shocks: [50, -25] } });
  const c = res.scenarios.find((s) => s.id === 'custom');
  // linear: −100·50 + −300·(−25) = −5000 + 7500 = 2500 ; Gamma: ½·1·2500 + ½·2·625 = 1250 + 625 = 1875
  near(c.linear, 2500); near(c.convexity, 1875); near(c.total, 4375);
  assert.equal(res.scenarios.length, 7);
});

test('Wasserfall: Segmente summieren sich zum Total', () => {
  const b = C.pnlBuckets([{ label: 'a', kr01: 1, gamma: 0 }, { label: 'b', kr01: -2, gamma: 0 }, { label: 'c', kr01: 3, gamma: 0 }], [10, 10, 10]);
  const w = C.waterfall(b);
  assert.deepEqual(w.steps.map((s) => [s.from, s.to]), [[0, 10], [10, -10], [-10, 20]]);
  assert.equal(w.total, 20);
});

test('EZB-CSV-Parser', () => {
  const csv = 'KEY,FREQ,TIME_PERIOD,OBS_VALUE,TITLE\nYC.B.U2.EUR.4F.G_N_A.SV_C_YM.BETA0,B,2026-12-01,1.5,"a, b"\nYC.B.U2.EUR.4F.G_N_A.SV_C_YM.TAU1,B,2026-12-01,0.9,x\nYC.B.U2.EUR.4F.G_N_A.SV_C_YM.BETA0,B,2026-12-02,,x\n';
  const o = C.parseEcbCsv(csv);
  assert.equal(o.length, 2);
  assert.equal(o[0].value, 1.5);
  const d = C.buildCurveData(o);
  assert.equal(d.dates.length, 0); // unvollständig -> verworfen
  assert.throws(() => C.parseEcbCsv('A,B\n1,2'));
});

test('Portfolio JSON Roundtrip und Validierung', () => {
  const p = { name: 'T', rows: [{ label: '5Y', kr01: -1234.5, gamma: 3 }], customShocks: [1] };
  const back = C.portfolioFromJson(C.portfolioToJson(p));
  assert.deepEqual(back.rows, p.rows);
  assert.equal(back.name, 'T');
  assert.throws(() => C.portfolioFromJson('{"format":"x"}'));
  assert.throws(() => C.portfolioFromJson(JSON.stringify({ format: 'zinskurven-lab/portfolio', buckets: [{ label: 'zzz', kr01: 1 }] })));
});

test('Attribution mit echten EZB-Daten: Σ Buckets = Gesamt, Vorzeichen', () => {
  const latest = data.dates.at(-1);
  const prev = C.comparisonDate(data.dates, latest, '1M');
  const years = [0.25, 1, 5, 10, 30];
  const now = C.ratesAt(C.paramsAt(data, latest), years);
  const then = C.ratesAt(C.paramsAt(data, prev), years);
  const d = C.deltaBp(now, then);
  const rows = years.map((y, i) => ({ label: String(y), kr01: -1000, gamma: 0 }));
  const b = C.pnlBuckets(rows, d);
  near(C.sum(b, (x) => x.total), -1000 * C.sum(d), 1e-6);
  d.forEach((x) => assert.ok(Math.abs(x) < 200, 'Δ plausibel (<200 bp/Monat)'));
});
