// Holt die komplette EZB-Zinskurvenhistorie (ab 2004-09-06) und verdichtet sie auf Monatsend-Werte für den Backtest.
// Quelle: EZB Data Portal, Datensatz YC (AAA-Staatsanleihen, Svensson, Spotraten) – Fixlaufzeiten SR_xx und Svensson-Parameter.
// Aufruf: node scripts/fetch-history.mjs data/history.json
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { splitCsvLine, PARAM_KEYS } from '../src/core.js';

const out = process.argv[2] || 'data/history.json';
const TENORS = ['3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '15Y', '20Y', '30Y'];
const base = 'https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.';
const start = '2004-09-06';

async function get(u) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(u, { headers: { Accept: 'text/csv' } }); if (r.ok) return await r.text(); throw new Error('HTTP ' + r.status); }
    catch (e) { if (i === 3) throw e; await new Promise((r) => setTimeout(r, 2000 * (i + 1))); }
  }
}
function parse(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const h = splitCsvLine(lines[0]);
  const ik = h.indexOf('DATA_TYPE_FM'), it = h.indexOf('TIME_PERIOD'), iv = h.indexOf('OBS_VALUE');
  const m = {};
  for (const l of lines.slice(1)) {
    const c = splitCsvLine(l); const v = parseFloat(c[iv]);
    if (!Number.isFinite(v)) continue;
    (m[c[ik]] ||= {})[c[it]] = v;
  }
  return m;
}
const keys = TENORS.map((t) => 'SR_' + t).concat(PARAM_KEYS);
const series = parse(await get(`${base}${keys.join('+')}?startPeriod=${start}&format=csvdata`));
// gemeinsame Handelstage
let days = Object.keys(series[keys[0]]);
for (const k of keys) days = days.filter((d) => series[k][d] != null);
days.sort();
// letzter Handelstag je Monat
const last = new Map();
for (const d of days) last.set(d.slice(0, 7), d);
let dates = [...last.values()];
// unvollständigen laufenden Monat verwerfen: nur Monatsenden, die vor dem letzten Handelstag-Monat liegen (oder ab 27. des Monats)
const lastDay = days.at(-1);
if (Number(lastDay.slice(8, 10)) < 27 && dates.at(-1) === lastDay) dates = dates.slice(0, -1);
const r4 = (x) => Math.round(x * 1e6) / 1e6;
const data = {
  meta: {
    source: 'Europäische Zentralbank – Euro area yield curves, AAA-Staatsanleihen (Svensson, Spotraten, stetige Verzinsung)',
    dataset: 'YC / B.U2.EUR.4F.G_N_A.SV_C_YM', url: 'https://data.ecb.europa.eu/data/datasets/YC',
    frequency: 'Monatsende (letzter Handelstag)', fetchedAt: new Date().toISOString(),
    from: dates[0], latest: dates.at(-1), n: dates.length, nDaily: days.length,
  },
  dates, tenors: TENORS,
  yields: Object.fromEntries(TENORS.map((t) => [t, dates.map((d) => r4(series['SR_' + t][d]))])),
  params: Object.fromEntries(PARAM_KEYS.map((k) => [k, dates.map((d) => r4(series[k][d]))])),
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data));
console.log(`OK ${out}: ${dates.length} Monatsenden (${days.length} Handelstage), ${dates[0]} … ${dates.at(-1)}`);
