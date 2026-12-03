// Laden der Zinskurve: Live-EZB → statische JSON (CI/Pages) → lokaler Cache. Offline bleibt die zuletzt gespeicherte Kurve nutzbar.
import { ecbUrls, parseEcbCsv, buildCurveData, buildEstr, validateCurveData, ECB } from './core.js';

const LS_KEY = 'zkl.curve.v1';

function readCache() {
  try { const d = JSON.parse(localStorage.getItem(LS_KEY)); return validateCurveData(d) ? d : null; } catch { return null; }
}
function writeCache(d) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch { /* Quota */ }
}
async function withTimeout(url, ms, opts = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
  finally { clearTimeout(t); }
}

async function fetchLive() {
  const start = new Date(Date.now() - 800 * 864e5).toISOString().slice(0, 10);
  const u = ecbUrls(start);
  const [yc, es] = await Promise.allSettled([withTimeout(u.yc, 12000, { headers: { Accept: 'text/csv' } }).then((r) => r.text()), withTimeout(u.estr, 12000, { headers: { Accept: 'text/csv' } }).then((r) => r.text())]);
  if (yc.status !== 'fulfilled') throw yc.reason;
  const curve = buildCurveData(parseEcbCsv(yc.value));
  const estr = es.status === 'fulfilled' ? buildEstr(parseEcbCsv(es.value)) : { dates: [], values: [] };
  const d = { meta: { source: 'EZB Data Portal API (live)', dataset: 'YC / B.U2.EUR.4F.G_N_A.SV_C_YM', url: ECB.portal, fetchedAt: new Date().toISOString(), latest: curve.dates.at(-1) }, ...curve, estr };
  if (!validateCurveData(d)) throw new Error('Ungültige Antwort');
  return d;
}
async function fetchSite() {
  const r = await withTimeout('./data/curve.json', 8000, { cache: 'no-cache' });
  const d = await r.json();
  if (!validateCurveData(d)) throw new Error('Ungültige curve.json');
  return d;
}

/** @returns {Promise<{data, origin:'live'|'site'|'cache', notes:string[]}>} */
export async function loadCurve({ preferLive = true } = {}) {
  const notes = [];
  const cands = [];
  if (preferLive) {
    try { const d = await fetchLive(); writeCache(d); return { data: d, origin: 'live', notes }; }
    catch (e) { notes.push('EZB-API nicht erreichbar (' + (e.message || e) + ') – Fallback wird verwendet.'); }
  }
  try { cands.push({ data: await fetchSite(), origin: 'site' }); } catch (e) { notes.push('Statische Kurve nicht ladbar (' + (e.message || e) + ').'); }
  const c = readCache();
  if (c) cands.push({ data: c, origin: 'cache' });
  if (!cands.length) throw new Error('Keine Kurvendaten verfügbar.');
  cands.sort((a, b) => (a.data.dates.at(-1) < b.data.dates.at(-1) ? 1 : -1));
  const best = cands[0];
  if (best.origin === 'site') writeCache(best.data);
  return { ...best, notes };
}
