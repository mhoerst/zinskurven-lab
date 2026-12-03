// Holt die EZB-Daten (Svensson-Parameter AAA-Staatsanleihen Euroraum + €STR) und schreibt data/curve.json.
// Aufruf: node scripts/fetch-curve.mjs [outfile] [Jahre Historie]
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ecbUrls, parseEcbCsv, buildCurveData, buildEstr, validateCurveData, svensson, paramsAt, ECB } from '../src/core.js';

const out = process.argv[2] || 'data/curve.json';
const years = Number(process.argv[3] || 2);
const start = new Date(Date.now() - years * 365.25 * 864e5).toISOString().slice(0, 10);
const urls = ecbUrls(start);

async function get(u) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(u, { headers: { Accept: 'text/csv' } }); if (r.ok) return await r.text(); throw new Error('HTTP ' + r.status); }
    catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 2000 * (i + 1))); }
  }
}
const curve = buildCurveData(parseEcbCsv(await get(urls.yc)));
let estr = { dates: [], values: [] };
try { estr = buildEstr(parseEcbCsv(await get(urls.estr))); } catch (e) { console.warn('€STR nicht verfügbar:', e.message); }
if (!validateCurveData(curve)) throw new Error('Ungültige Kurvendaten');
const latest = curve.dates.at(-1);
const p = paramsAt(curve, latest);
const data = {
  meta: {
    source: 'Europäische Zentralbank – Euro area yield curves, AAA-Staatsanleihen (Svensson-Modell, stetige Verzinsung, Spotraten)',
    dataset: 'YC / B.U2.EUR.4F.G_N_A.SV_C_YM', estr: 'EST / B.EU000A2X2A25.WT',
    url: ECB.portal, fetchedAt: new Date().toISOString(), latest, from: curve.dates[0], n: curve.dates.length,
    check10Y: Number(svensson(p, 10).toFixed(6)),
    note: 'Öffentliche Marktdaten; keine Bankdaten.',
  },
  ...curve, estr,
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data));
console.log(`OK ${out}: ${curve.dates.length} Tage, ${curve.dates[0]} … ${latest}, 10Y=${data.meta.check10Y}%, €STR ${estr.values.at(-1)} (${estr.dates.at(-1)})`);
