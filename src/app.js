import * as C from './core.js';
import { loadCurve } from './data.js';
import { lineChart, barChart, waterfallChart } from './charts.js';
import { initExtra, renderExtra } from './extra-ui.js';

const $ = (id) => document.getElementById(id);
const nf = (d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const N0 = nf(0), N1 = nf(1), N2 = nf(2), N3 = nf(3);
const compact = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 });
const MINUS = '\u2212';
const sgn = (s) => s.replace('-', MINUS);
const eur = (v, d = 0) => sgn(nf(d).format(Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v)) + ' €';
const eurC = (v) => (Math.abs(v) >= 1e6 ? sgn(N2.format(v / 1e6)) + ' Mio.' : sgn(N0.format(Math.abs(v) < 0.5 ? 0 : v)));
const bp = (v, d = 1) => sgn(nf(d).format(Math.abs(v) < 0.05 ? 0 : v));
const pct = (v) => sgn(N3.format(v)) + ' %';
const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
const cls = (v) => (v < 0 ? 'neg' : v > 0 ? 'pos' : '');
const fmtIn = (v) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6 }).format(v);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Zustand ----------
const SAMPLE = [
  ['3M', 1200, 0], ['6M', 800, 0], ['1Y', -2500, 0.2], ['2Y', -6200, 1], ['3Y', -9800, 2], ['5Y', -14500, 5],
  ['7Y', -11000, 7], ['10Y', -16000, 15], ['15Y', -4200, 8], ['20Y', -2100, 5], ['30Y', -900, 4],
].map(([label, kr01, gamma]) => ({ label, kr01, gamma }));

const state = {
  name: 'Beispielportfolio (synthetisch)',
  rows: SAMPLE.map((r) => ({ ...r })),
  cmpMode: '1M', cmpDate: '',
  floor: true,
  custom: { name: 'Eigenes Szenario', shocks: {} },
  selScen: 'parallel_up',
  learn: false,
};
let D = null;       // Kurvendaten
let origin = '';    // live | site | cache

function saveState() { try { localStorage.setItem('zkl.state.v1', JSON.stringify(state)); } catch {} }
function restoreState() {
  try {
    const s = JSON.parse(localStorage.getItem('zkl.state.v1'));
    if (s && Array.isArray(s.rows) && s.rows.length) Object.assign(state, s);
  } catch {}
}

// ---------- Berechnung ----------
function compute() {
  if (!D) return null;
  const latest = D.dates.at(-1);
  const pNow = C.paramsAt(D, latest);
  let cmp = state.cmpMode === 'date' ? C.comparisonDate(D.dates, latest, state.cmpDate || latest) : C.comparisonDate(D.dates, latest, state.cmpMode);
  const warnCmp = cmp == null;
  if (cmp == null) cmp = D.dates[0];
  const pThen = C.paramsAt(D, cmp);
  const valid = state.rows.map((r, i) => ({ ...r, i, years: C.parseTenor(r.label) })).filter((r) => r.years != null);
  const years = valid.map((r) => r.years);
  const rNow = C.ratesAt(pNow, years), rThen = C.ratesAt(pThen, years);
  const d = C.deltaBp(rNow, rThen);
  const rows = valid.map((r) => ({ label: r.label, kr01: r.kr01 || 0, gamma: r.gamma || 0 }));
  const attr = C.pnlBuckets(rows, d, true);
  const customShocks = valid.map((r) => Number(state.custom.shocks[r.label]) || 0);
  const ev = C.evaluateScenarios(rows, years, rNow, { applyFloor: state.floor, useGamma: true, custom: { name: state.custom.name || 'Eigenes Szenario', shocks: customShocks } });
  return { latest, cmp, warnCmp, pNow, pThen, valid, years, rNow, rThen, d, rows, attr, ev, customShocks };
}

// ---------- Rendering ----------
function renderStatus() {
  const el = $('status'), t = $('statusText');
  if (!D) { el.className = 'status'; t.textContent = 'Lade Kurve …'; return; }
  const latest = D.dates.at(-1);
  const age = Math.round((Date.now() - new Date(latest + 'T00:00:00Z')) / 864e5);
  const stale = age > 6 ? ` · ⚠ ${age} Tage alt` : '';
  const m = { live: ['live', `Live · EZB-API · Kurve vom ${fmtDate(latest)}`], site: ['site', `Gebündelte EZB-Kurve · Stand ${fmtDate(latest)}`], cache: ['cache', `Offline · zuletzt gespeicherte Kurve vom ${fmtDate(latest)}`] }[origin];
  el.className = 'status ' + m[0];
  t.textContent = m[1] + stale;
}

function renderMeta() {
  if (!D) return;
  const m = D.meta || {};
  const lastE = D.estr && D.estr.dates.length ? `${N3.format(D.estr.values.at(-1))} % (${fmtDate(D.estr.dates.at(-1))})` : 'nicht verfügbar';
  const o = { live: 'Live von der EZB-API abgerufen', site: 'Statische JSON aus dem Build/der CI (EZB-Daten)', cache: 'Lokaler Browser-Cache (zuletzt erfolgreicher Abruf)' }[origin];
  $('metaBox').innerHTML = `
    <dt>Quelle</dt><dd>EZB, Euro area yield curves – AAA-Staatsanleihen des Euroraums, Svensson-Modell, Spotraten, stetige Verzinsung</dd>
    <dt>Datensatz</dt><dd><code>YC/B.U2.EUR.4F.G_N_A.SV_C_YM</code> (Parameter β0–β3, τ1, τ2)</dd>
    <dt>Stichtag</dt><dd><b>${fmtDate(D.dates.at(-1))}</b> (Historie ab ${fmtDate(D.dates[0])}, ${D.dates.length} Handelstage)</dd>
    <dt>€STR</dt><dd>${lastE}</dd>
    <dt>Herkunft</dt><dd>${o}${m.fetchedAt ? ' · Abruf ' + new Date(m.fetchedAt).toLocaleString('de-DE') : ''}</dd>
    <dt>Lizenz</dt><dd>EZB-Daten: Nutzung mit Quellenangabe gemäß <a href="https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html" target="_blank" rel="noopener">EZB-Hinweis</a></dd>`;
}

function renderBucketTable() {
  const body = $('bucketBody');
  body.innerHTML = state.rows.map((r, i) => {
    const y = C.parseTenor(r.label);
    const warn = y != null && (y < 0.25 || y > 30) ? ' <span class="warn-i" title="Außerhalb des EZB-Kalibrierbereichs (3M–30J): Extrapolation der Svensson-Kurve">⚠</span>' : '';
    return `<tr data-i="${i}">
      <td><input type="text" data-f="label" value="${esc(r.label)}" aria-label="Laufzeit Zeile ${i + 1}" class="${y == null ? 'bad' : ''}" size="6"></td>
      <td class="num" data-c="years">${y == null ? '<span class="neg">ungültig</span>' : N2.format(y)}${warn}</td>
      <td><input type="text" inputmode="decimal" data-f="kr01" value="${fmtIn(r.kr01)}" aria-label="KR01 ${esc(r.label)}"></td>
      <td><input type="text" inputmode="decimal" data-f="gamma" value="${fmtIn(r.gamma || 0)}" aria-label="Gamma ${esc(r.label)}"></td>
      <td class="num" data-c="rate">–</td>
      <td><button class="btn ghost mini" data-del="${i}" aria-label="Zeile entfernen" title="Zeile entfernen">✕</button></td></tr>`;
  }).join('');
  renderSums();
}
function renderSums() {
  const k = state.rows.reduce((s, r) => s + (C.parseTenor(r.label) != null ? r.kr01 || 0 : 0), 0);
  const g = state.rows.reduce((s, r) => s + (C.parseTenor(r.label) != null ? r.gamma || 0 : 0), 0);
  $('sumKr').innerHTML = `<span class="${cls(k)}">${eur(k)}</span> / bp`;
  $('sumGa').textContent = N2.format(g);
  const R = compute();
  if (R) document.querySelectorAll('#bucketBody tr').forEach((tr) => {
    const v = R.valid.findIndex((x) => x.i === Number(tr.dataset.i));
    tr.querySelector('[data-c=rate]').textContent = v >= 0 ? pct(R.rNow[v]) : '–';
  });
}

function setHtml(id, h) { $(id).innerHTML = h; }

function renderCurve(R) {
  if (!R) return;
  $('cmpInfo').textContent = `Aktuell: ${fmtDate(R.latest)} · Vergleich: ${fmtDate(R.cmp)}${R.warnCmp ? ' (kein früheres Datum verfügbar – ältester Stand verwendet)' : ''}`;
  const total = C.sum(R.attr, (x) => x.total), lin = C.sum(R.attr, (x) => x.linear), con = C.sum(R.attr, (x) => x.convexity);
  const best = R.attr.reduce((a, b) => (Math.abs(b.total) > Math.abs(a.total) ? b : a), R.attr[0] || { label: '–', total: 0 });
  const r10 = C.svensson(R.pNow, 10), r10t = C.svensson(R.pThen, 10);
  $('kpis').innerHTML = `
    <div class="kpi"><div class="l">P&amp;L (ΔPV) seit ${fmtDate(R.cmp)}</div><div class="v ${cls(total)}">${eur(total)}</div><div class="s">Σ KR01·Δr${con ? ' + ½ΓΔr²' : ''}</div></div>
    <div class="kpi"><div class="l">davon linear / Konvexität</div><div class="v">${eur(lin)} / ${eur(con)}</div><div class="s">Linearterm / Gamma-Korrektur</div></div>
    <div class="kpi"><div class="l">Größter Beitrag</div><div class="v ${cls(best.total)}">${esc(best.label)}: ${eur(best.total)}</div><div class="s">Bucket mit größtem |ΔPV|</div></div>
    <div class="kpi"><div class="l">10Y-Spotrate (EZB AAA)</div><div class="v">${pct(r10)}</div><div class="s">${bp((r10 - r10t) * 100)} bp ggü. ${fmtDate(R.cmp)}</div></div>`;
  // Kurvendiagramm
  const maxY = Math.max(30, ...R.years), minY = Math.min(0.25, ...R.years);
  const grid = []; for (let i = 0; i <= 90; i++) grid.push(minY + ((maxY - minY) * (i / 90) ** 2));
  const seriesNow = grid.map((m) => [m, C.svensson(R.pNow, m)]);
  const seriesThen = grid.map((m) => [m, C.svensson(R.pThen, m)]);
  const pts = [];
  if (D.estr && D.estr.values.length) pts.push({ x: 1 / 365, y: D.estr.values.at(-1), text: '€STR', label: `€STR ${N3.format(D.estr.values.at(-1))} % (${fmtDate(D.estr.dates.at(-1))})` });
  setHtml('chCurve', lineChart({
    title: 'Aktuelle EZB-Zinskurve (AAA-Staatsanleihen) und Vergleichskurve',
    series: [
      { name: `Aktuell ${fmtDate(R.latest)}`, color: 'var(--c1)', points: seriesNow, markers: R.valid.map((r, i) => [r.years, R.rNow[i], `${r.label}: ${pct(R.rNow[i])}`]) },
      { name: `Vergleich ${fmtDate(R.cmp)}`, color: 'var(--c2)', dash: true, points: seriesThen },
    ],
    xTicks: R.valid.map((r) => ({ v: r.years, label: r.label })), yLabel: 'Spotrate in %', yFmt: (v) => N2.format(v), points: pts,
  }));
  $('curveCap').textContent = 'Quelle: EZB, Svensson-Spotraten';
  setHtml('chDelta', barChart({ title: 'Zinsänderung je Bucket in bp', labels: R.valid.map((r) => r.label), values: R.d, yLabel: 'Δr in bp', fmt: (v) => bp(v), colorFn: (v) => (v >= 0 ? 'var(--c2)' : 'var(--c4)') }));
  const wf = C.waterfall(R.attr);
  setHtml('chPnl', R.attr.length ? waterfallChart({ title: 'P&L-Attribution je Bucket (Wasserfall)', steps: wf.steps, total: wf.total, yLabel: 'ΔPV in EUR', fmt: (v) => eurC(v) }) : '<p class="muted">Keine gültigen Buckets.</p>');
  const hasG = R.attr.some((a) => a.convexity !== 0);
  $('attrTable').innerHTML = `<thead><tr><th>Bucket</th><th class="num">Zins aktuell</th><th class="num">Zins Vergleich</th><th class="num">Δr (bp)</th><th class="num">KR01 (EUR/bp)</th><th class="num">P&amp;L linear</th>${hasG ? '<th class="num">Konvexität</th>' : ''}<th class="num">P&amp;L gesamt</th></tr></thead><tbody>` +
    R.attr.map((a, i) => `<tr><td><b>${esc(a.label)}</b></td><td class="num">${pct(R.rNow[i])}</td><td class="num">${pct(R.rThen[i])}</td><td class="num ${cls(a.delta)}">${bp(a.delta)}</td><td class="num">${eur(R.rows[i].kr01)}</td><td class="num ${cls(a.linear)}">${eur(a.linear)}</td>${hasG ? `<td class="num ${cls(a.convexity)}">${eur(a.convexity)}</td>` : ''}<td class="num ${cls(a.total)}"><b>${eur(a.total)}</b></td></tr>`).join('') +
    `</tbody><tfoot><tr><td>Summe</td><td></td><td></td><td></td><td class="num">${eur(C.sum(R.rows, (r) => r.kr01))}</td><td class="num ${cls(lin)}">${eur(lin)}</td>${hasG ? `<td class="num ${cls(con)}">${eur(con)}</td>` : ''}<td class="num ${cls(total)}">${eur(total)}</td></tr></tfoot>`;
}

function renderScen(R) {
  if (!R) return;
  const { scenarios, worst } = R.ev;
  const hasG = scenarios.some((s) => s.convexity !== 0);
  const gsum = C.sum(R.rows, (r) => Math.abs(r.gamma));
  $('gammaInfo').textContent = gsum ? 'Gamma-Werte vorhanden → Konvexitätsterm ½·Γ·Δr² ist in ΔPV enthalten.' : 'Kein Gamma eingegeben → rein lineare Näherung (KR01·Δr).';
  $('worstPill').className = 'pill ' + (worst.total < 0 ? 'bad' : '');
  $('worstPill').textContent = `Schlechtester Fall: ${worst.short} · ${eur(worst.total)}`;
  $('scenTable').innerHTML = `<thead><tr><th>Szenario</th><th class="num">ΔPV gesamt</th><th class="num">linear</th>${hasG ? '<th class="num">Konvexität</th>' : ''}</tr></thead><tbody>` +
    scenarios.map((s) => `<tr class="clickable ${s.id === state.selScen ? 'sel' : ''} ${s === worst ? 'worst' : ''}" data-scen="${s.id}" tabindex="0"><td>${esc(s.name)}${s === worst ? ' <span class="neg" title="Schlechtester Fall">◄</span>' : ''}</td><td class="num ${cls(s.total)}"><b>${eur(s.total)}</b></td><td class="num ${cls(s.linear)}">${eur(s.linear)}</td>${hasG ? `<td class="num ${cls(s.convexity)}">${eur(s.convexity)}</td>` : ''}</tr>`).join('') + '</tbody>';
  setHtml('chScen', barChart({ title: 'ΔPV je Szenario', labels: scenarios.map((s) => s.short), values: scenarios.map((s) => s.total), yLabel: 'ΔPV in EUR', fmt: (v) => eurC(v) }));
  let sel = scenarios.find((s) => s.id === state.selScen);
  if (!sel) { sel = scenarios[0]; state.selScen = sel.id; }
  $('selTitle').textContent = sel.name;
  const wf = C.waterfall(sel.buckets);
  setHtml('chScenWf', waterfallChart({ title: 'ΔPV-Wasserfall ' + sel.name, steps: wf.steps, total: wf.total, yLabel: 'ΔPV in EUR', fmt: (v) => eurC(v) }));
  $('selTable').innerHTML = `<thead><tr><th>Bucket</th><th class="num">Zins aktuell</th><th class="num">Schock (bp)</th><th class="num">Zins neu</th><th class="num">ΔPV linear</th>${hasG ? '<th class="num">Konvexität</th>' : ''}<th class="num">ΔPV</th></tr></thead><tbody>` +
    sel.buckets.map((b, i) => `<tr><td><b>${esc(b.label)}</b></td><td class="num">${pct(R.rNow[i])}</td><td class="num ${cls(sel.shocks[i])}">${bp(sel.shocks[i])}</td><td class="num">${pct(R.rNow[i] + sel.shocks[i] / 100)}</td><td class="num ${cls(b.linear)}">${eur(b.linear)}</td>${hasG ? `<td class="num ${cls(b.convexity)}">${eur(b.convexity)}</td>` : ''}<td class="num ${cls(b.total)}">${eur(b.total)}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td>Summe</td><td></td><td></td><td></td><td class="num">${eur(sel.linear)}</td>${hasG ? `<td class="num">${eur(sel.convexity)}</td>` : ''}<td class="num ${cls(sel.total)}">${eur(sel.total)}</td></tr></tfoot>`;
  // Matrix
  const maxAbs = Math.max(1, ...scenarios.flatMap((s) => s.buckets.map((b) => Math.abs(b.total))));
  const heat = (v) => `background:${v < 0 ? 'rgba(210,59,75,' : 'rgba(20,145,95,'}${(0.08 + 0.42 * Math.abs(v) / maxAbs).toFixed(2)})`;
  $('matrixTable').innerHTML = `<thead><tr><th>Szenario</th>${R.valid.map((r) => `<th class="num">${esc(r.label)}</th>`).join('')}<th class="num">Σ</th></tr></thead><tbody>` +
    scenarios.map((s) => `<tr><td>${esc(s.short)}</td>${s.buckets.map((b) => `<td class="num" style="${heat(b.total)}">${eurC(b.total)}</td>`).join('')}<td class="num ${cls(s.total)}"><b>${eurC(s.total)}</b></td></tr>`).join('') + '</tbody>';
  // Eigenes Szenario
  const act = document.activeElement;
  if (!(act && act.closest && act.closest('#cuTable'))) {
    $('cuTable').innerHTML = `<thead><tr><th>Bucket</th><th class="num">Schock (bp)</th></tr></thead><tbody>` +
      R.valid.map((r, i) => `<tr><td><b>${esc(r.label)}</b></td><td><input type="text" inputmode="decimal" data-cu="${esc(r.label)}" value="${esc(String(R.customShocks[i]).replace('.', ','))}" aria-label="Schock ${esc(r.label)} in bp"></td></tr>`).join('') + '</tbody>';
  }
}

function renderLab() {
  const T = Number($('labT').value), y = (C.parseNumber($('labY').value) || 0) / 100, s = Number($('labShock').value);
  $('labShockV').textContent = (s >= 0 ? '+' : MINUS) + Math.abs(s);
  const N = 1e6, pv = N * Math.exp(-y * T), kr = -T * pv * 1e-4, ga = T * T * pv * 1e-8;
  const ex = (sh) => N * Math.exp(-(y + sh / 1e4) * T) - pv;
  const lin = kr * s, quad = lin + 0.5 * ga * s * s, exact = ex(s);
  $('labTable').innerHTML = `<thead><tr><th>Methode</th><th class="num">ΔPV (EUR)</th><th class="num">Fehler ggü. exakt</th></tr></thead><tbody>
    <tr><td>Exakt (Neubewertung)</td><td class="num"><b>${eur(exact)}</b></td><td class="num">–</td></tr>
    <tr><td>Linear: KR01·Δr (KR01 = ${eur(kr, 2)}/bp)</td><td class="num">${eur(lin)}</td><td class="num ${cls(lin - exact)}">${eur(lin - exact)}</td></tr>
    <tr><td>+ Konvexität ½·Γ·Δr² (Γ = ${N3.format(ga)} EUR/bp²)</td><td class="num">${eur(quad)}</td><td class="num ${cls(quad - exact)}">${eur(quad - exact)}</td></tr></tbody>`;
  const xs = []; for (let b = -300; b <= 300; b += 10) xs.push(b);
  setHtml('chLab', lineChart({
    title: 'ΔPV in Abhängigkeit vom Zinsschock: exakt, linear, mit Konvexität', xRange: [-300, 300],
    series: [
      { name: 'exakt', color: 'var(--c1)', points: xs.map((b) => [b, ex(b)]) },
      { name: 'linear', color: 'var(--c2)', dash: true, points: xs.map((b) => [b, kr * b]) },
      { name: '+ Konvexität', color: 'var(--c4)', dash: true, points: xs.map((b) => [b, kr * b + 0.5 * ga * b * b]) },
    ],
    xTicks: [-300, -200, -100, 0, 100, 200, 300].map((v) => ({ v, label: (v > 0 ? '+' : v < 0 ? MINUS : '') + Math.abs(v) + ' bp' })),
    yLabel: 'ΔPV in EUR', yFmt: (v) => eurC(v), points: [{ x: s, y: exact, text: '', label: 'aktueller Schock' }],
  }));
}

let raf = 0;
function renderResults() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    const R = compute();
    renderSums();
    renderCurve(R); renderScen(R); renderLab();
    renderExtra(D);
    saveState();
  });
}

// ---------- Hilfen ----------
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3200); }
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (s) => (s || 'portfolio').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '') || 'portfolio';
const getPfs = () => { try { return JSON.parse(localStorage.getItem('zkl.portfolios.v1')) || {}; } catch { return {}; } };
const setPfs = (o) => { try { localStorage.setItem('zkl.portfolios.v1', JSON.stringify(o)); } catch { toast('Speichern nicht möglich (Browser-Speicher voll/gesperrt).'); } };
function renderPfList() {
  const o = getPfs(), names = Object.keys(o);
  $('pfList').innerHTML = names.length ? names.map((n) => `<option>${esc(n)}</option>`).join('') : '<option value="">(noch nichts gespeichert)</option>';
}
function applyRows(rows, { append = false } = {}) {
  const base = append ? state.rows.filter((r) => !rows.some((n) => n.label === r.label)) : [];
  state.rows = base.concat(rows).sort((a, b) => (C.parseTenor(a.label) ?? 99) - (C.parseTenor(b.label) ?? 99));
  renderBucketTable(); renderResults();
}

// ---------- Ereignisse ----------
function bind() {
  // Tabs
  const tabs = [...document.querySelectorAll('[role=tab]')];
  const show = (id) => {
    tabs.forEach((t) => { const on = t.id === id; t.setAttribute('aria-selected', on); $(t.getAttribute('aria-controls')).hidden = !on; });
    history.replaceState(null, '', '#' + id.replace('tab-', ''));
  };
  tabs.forEach((t) => t.addEventListener('click', () => show(t.id)));
  tabs.forEach((t, i) => t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); show(n.id); } }));
  const h = location.hash.slice(1); if (h && $('tab-' + h)) show('tab-' + h);

  // Theme & Lernen
  $('btnTheme').onclick = () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const n = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = n; try { localStorage.setItem('zkl.theme', n); } catch {}
  };
  $('learnToggle').checked = state.learn; document.body.classList.toggle('learn', state.learn);
  $('learnToggle').onchange = (e) => { state.learn = e.target.checked; document.body.classList.toggle('learn', state.learn); saveState(); };

  // Bucket-Tabelle
  const body = $('bucketBody');
  body.addEventListener('input', (e) => {
    const tr = e.target.closest('tr'); if (!tr) return;
    const i = Number(tr.dataset.i), f = e.target.dataset.f, r = state.rows[i];
    if (f === 'label') { r.label = e.target.value.trim().toUpperCase(); const y = C.parseTenor(r.label); e.target.classList.toggle('bad', y == null); tr.querySelector('[data-c=years]').textContent = y == null ? 'ungültig' : N2.format(y); }
    else { const v = C.parseNumber(e.target.value); e.target.classList.toggle('bad', !Number.isFinite(v) && e.target.value.trim() !== ''); r[f] = Number.isFinite(v) ? v : 0; }
    renderResults();
  });
  body.addEventListener('change', (e) => { if (e.target.dataset.f === 'label') applyRows(state.rows.slice()); else if (e.target.dataset.f) { const r = state.rows[Number(e.target.closest('tr').dataset.i)]; e.target.value = fmtIn(r[e.target.dataset.f]); } });
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { state.rows.splice(Number(b.dataset.del), 1); renderBucketTable(); renderResults(); } });
  body.addEventListener('paste', (e) => {
    const t = (e.clipboardData || window.clipboardData).getData('text');
    if (/[\t\n;]/.test(t)) { e.preventDefault(); const p = C.parseBucketText(t); if (p.rows.length) { applyRows(p.rows); toast(`${p.rows.length} Zeilen aus der Zwischenablage übernommen`); } else toast('Einfügen nicht erkannt – Format: Laufzeit ⇥ KR01'); }
  });
  $('btnAddRow').onclick = () => { state.rows.push({ label: '4Y', kr01: 0, gamma: 0 }); renderBucketTable(); renderResults(); const ins = body.querySelectorAll('tr:last-child input')[0]; if (ins) { ins.focus(); ins.select(); }; };
  $('btnSample').onclick = () => { state.name = 'Beispielportfolio (synthetisch)'; $('pfName').value = state.name; applyRows(SAMPLE.map((r) => ({ ...r }))); toast('Synthetisches Beispiel geladen'); };
  $('btnClear').onclick = () => { applyRows(C.DEFAULT_TENORS.map((label) => ({ label, kr01: 0, gamma: 0 }))); toast('Alle Werte auf 0 gesetzt'); };
  $('btnPasteToggle').onclick = () => { const b = $('pasteBox'); b.hidden = !b.hidden; if (!b.hidden) $('pasteArea').focus(); };
  const doPaste = (append) => {
    const p = C.parseBucketText($('pasteArea').value), m = $('pasteMsg');
    if (!p.rows.length) { m.className = 'msg bad'; m.textContent = 'Keine gültigen Zeilen erkannt.'; return; }
    applyRows(p.rows, { append });
    m.className = 'msg ok'; m.textContent = `${p.rows.length} Zeilen übernommen${p.skipped.length ? `, ${p.skipped.length} übersprungen (${p.skipped.slice(0, 2).map((s) => '„' + s.slice(0, 20) + '“').join(', ')})` : ''}.`;
  };
  $('btnPasteApply').onclick = () => doPaste(false);
  $('btnPasteAppend').onclick = () => doPaste(true);

  // Portfolios
  $('pfName').oninput = (e) => { state.name = e.target.value; saveState(); };
  const current = () => ({ name: state.name, rows: state.rows.filter((r) => C.parseTenor(r.label) != null), customShocks: state.custom.shocks });
  $('btnSave').onclick = () => { const n = (state.name || '').trim(); if (!n) return toast('Bitte einen Namen vergeben'); const o = getPfs(); o[n] = { ...current(), saved: new Date().toISOString() }; setPfs(o); renderPfList(); $('pfList').value = n; toast(`„${n}“ lokal gespeichert`); };
  $('btnLoad').onclick = () => { const o = getPfs(), n = $('pfList').value; if (!o[n]) return; state.name = n; $('pfName').value = n; state.custom.shocks = o[n].customShocks || {}; applyRows(o[n].rows); toast(`„${n}“ geladen`); };
  $('btnDelete').onclick = () => { const o = getPfs(), n = $('pfList').value; if (!o[n]) return; if (!confirm(`Portfolio „${n}“ löschen?`)) return; delete o[n]; setPfs(o); renderPfList(); toast('Gelöscht'); };
  $('btnExportJson').onclick = () => download(`zinskurven-lab_${slug(state.name)}.json`, C.portfolioToJson(current()), 'application/json');
  $('btnExportCsv').onclick = () => download(`zinskurven-lab_${slug(state.name)}.csv`, '\ufeff' + C.toCsv(current().rows), 'text/csv;charset=utf-8');
  $('fileImport').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const text = await f.text();
      if (/^\s*\{/.test(text)) { const p = C.portfolioFromJson(text); state.name = p.name; $('pfName').value = p.name; if (p.customShocks && !Array.isArray(p.customShocks)) state.custom.shocks = p.customShocks; applyRows(p.rows); toast(`Import: ${p.rows.length} Buckets (JSON)`); }
      else { const p = C.parseBucketText(text.replace(/^\ufeff/, '')); if (!p.rows.length) throw new Error('Keine gültigen Zeilen in der Datei'); applyRows(p.rows); toast(`Import: ${p.rows.length} Buckets (CSV)`); }
    } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
    e.target.value = '';
  };

  // Vergleich
  $('cmpMode').value = state.cmpMode;
  $('cmpMode').onchange = (e) => { state.cmpMode = e.target.value; $('cmpDateWrap').hidden = e.target.value !== 'date'; renderResults(); };
  $('cmpDate').onchange = (e) => { state.cmpDate = e.target.value; renderResults(); };
  $('cmpDateWrap').hidden = state.cmpMode !== 'date';

  // Szenarien
  $('optFloor').checked = state.floor;
  $('optFloor').onchange = (e) => { state.floor = e.target.checked; renderResults(); };
  const pick = (e) => { const tr = e.target.closest('[data-scen]'); if (tr) { state.selScen = tr.dataset.scen; renderResults(); } };
  $('scenTable').addEventListener('click', pick);
  $('scenTable').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  $('cuName').oninput = (e) => { state.custom.name = e.target.value; renderResults(); };
  $('cuTable').addEventListener('input', (e) => { const l = e.target.dataset.cu; if (!l) return; const v = C.parseNumber(e.target.value); e.target.classList.toggle('bad', !Number.isFinite(v) && e.target.value.trim() !== ''); state.custom.shocks[l] = Number.isFinite(v) ? v : 0; renderResults(); });
  const setAll = (f) => { const R = compute(); R.valid.forEach((r, i) => (state.custom.shocks[r.label] = f(i, R))); $('cuTable').innerHTML = ''; state.selScen = 'custom'; renderResults(); };
  $('cuApplyPar').onclick = () => { const v = C.parseNumber($('cuPar').value); if (Number.isFinite(v)) setAll(() => v); };
  $('cuZero').onclick = () => setAll(() => 0);
  $('cuFromHist').onclick = () => setAll((i, R) => Math.round(R.d[i] * 10) / 10);

  // Lab
  ['labT', 'labY', 'labShock'].forEach((id) => $(id).addEventListener('input', renderLab));

  $('btnRefresh').onclick = () => init(true);
  addEventListener('online', () => init(false));
}

async function init(manual) {
  $('btnRefresh').disabled = true;
  try {
    const res = await loadCurve({ preferLive: true });
    D = res.data; origin = res.origin;
    const n = $('notice');
    if (res.origin !== 'live') { n.hidden = false; n.innerHTML = `<b>Offline-Modus:</b> ${esc(res.notes.join(' '))} Es wird die ${res.origin === 'cache' ? 'zuletzt lokal gespeicherte' : 'mitgelieferte'} Kurve vom <b>${fmtDate(D.dates.at(-1))}</b> verwendet.`; }
    else n.hidden = true;
    if (manual) toast(res.origin === 'live' ? 'Kurve aktualisiert (EZB live)' : 'EZB nicht erreichbar – Fallback-Kurve aktiv');
  } catch (e) {
    $('status').className = 'status err'; $('statusText').textContent = 'Keine Kurvendaten';
    $('notice').hidden = false; $('notice').textContent = 'Kurvendaten konnten nicht geladen werden: ' + e.message;
  }
  $('btnRefresh').disabled = false;
  renderStatus(); renderMeta();
  const latest = D && D.dates.at(-1); if (latest) { $('cmpDate').max = latest; if (!state.cmpDate) $('cmpDate').value = D.dates.at(-23) || D.dates[0]; else $('cmpDate').value = state.cmpDate; }
  renderBucketTable(); renderResults();
  if (window.renderMathInElement && !init.math) { init.math = true; renderMathInElement(document.body, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false }); }
}

initExtra({ applyRows: (rows, name) => { state.rows = rows.map((r) => ({ ...r })); state.name = name; $('pfName').value = name; renderBucketTable(); renderResults(); toast('Sensitivitäten ersetzt: ' + name); document.getElementById('tab-portfolio').click(); } });
restoreState();
$('pfName').value = state.name;
renderPfList();
bind();
init(false);
window.__zkl = { state, compute: () => compute(), core: C };
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('./sw.js').catch(() => {});
