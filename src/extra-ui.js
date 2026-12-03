// UI für CSRBB, ΔEVE/ΔNII, Backtest und Praktikanten-Guide (Reiter 4–7).
import * as C from './core.js';
import * as I from './irrbb.js';
import * as S from './csrbb.js';
import * as B from './backtest.js';
import { barChart, lineChart } from './charts.js';
import { renderMarkdown } from './md.js';

const $ = (id) => document.getElementById(id);
const nfd = (d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const MINUS = '\u2212';
const f = (v, d = 1) => nfd(d).format(Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).replace('-', MINUS);
const pc = (v, d = 1) => f(v * 100, d) + ' %';
const cls = (v) => (v < 0 ? 'neg' : v > 0 ? 'pos' : '');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = 'zkl.extra.v1', LS_CAL = 'zkl.calib.v1';

const clone = (o) => JSON.parse(JSON.stringify(o));
const X = {
  book: clone(I.EXAMPLE_BOOK), floor: true, sotE: 15, sotN: 5,
  cs: { notional: clone(S.EXAMPLE_NOTIONAL), spread: clone(S.EXAMPLE_SPREAD), scen: 'mild', shocks: clone(S.SPREAD_SCENARIOS[0].shocks), tier1: 150 },
  bt: { from: '', h: 12 },
};
let D = null, hooks = {}, hist = null, guideLoaded = false;
try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.book && s.cs) Object.assign(X, s); } catch {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(X)); } catch {} };
const num = (v) => { const x = C.parseNumber(v); return Number.isFinite(x) ? x : 0; };

// ---------- Kalibrierungslog (Schätzen vor Aufdecken) ----------
function readCal() { try { return JSON.parse(localStorage.getItem(LS_CAL)) || []; } catch { return []; } }
function writeCal(a) { try { localStorage.setItem(LS_CAL, JSON.stringify(a.slice(-100))); } catch {} }

/** Karte „Erst schätzen, dann aufdecken“. getActual() → {value, label, unit}. */
function predictCard(hostId, topic, question, getActual, unit) {
  const host = $(hostId);
  if (host.dataset.built) return; host.dataset.built = '1';
  host.innerHTML = `<div class="card-h"><h2>🎯 Erst schätzen, dann aufdecken</h2><span class="pill">Lernen</span></div>
    <p class="small">${esc(question)}</p>
    <div class="row gap wrap"><label class="fld inline"><span>Dein Tipp (${esc(unit)})</span><input type="text" inputmode="decimal" data-guess size="9" placeholder="z. B. −20"></label>
    <button class="btn" data-reveal>Aufdecken</button><button class="btn ghost" data-clear>Log löschen</button></div>
    <div class="msg-box" data-result aria-live="polite"></div>
    <div class="table-wrap"><table class="tbl small" data-log></table></div>`;
  const log = host.querySelector('[data-log]');
  const renderLog = () => {
    const all = readCal().filter((e) => e.topic === topic);
    if (!all.length) { log.innerHTML = '<tbody><tr><td class="muted">Noch keine Einträge – jeder Tipp schärft dein Gefühl für Größenordnungen.</td></tr></tbody>'; return; }
    const hitSign = all.filter((e) => e.signOk).length, hit50 = all.filter((e) => e.within50).length;
    log.innerHTML = `<thead><tr><th>Datum</th><th class="num">Tipp</th><th class="num">Ergebnis</th><th class="num">Abweichung</th><th>Vorzeichen</th></tr></thead><tbody>` +
      all.slice(-6).reverse().map((e) => `<tr><td>${esc(e.date)}</td><td class="num">${f(e.guess, 1)}</td><td class="num">${f(e.actual, 1)}</td><td class="num">${e.actual ? f(((e.guess - e.actual) / Math.abs(e.actual)) * 100, 0) + ' %' : '–'}</td><td>${e.signOk ? '✓' : '✗'}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td colspan="5">Trefferquote Vorzeichen: <b>${hitSign}/${all.length}</b> · Größenordnung ±50 %: <b>${hit50}/${all.length}</b></td></tr></tfoot>`;
  };
  host.querySelector('[data-reveal]').onclick = () => {
    const raw = host.querySelector('[data-guess]').value; const g = C.parseNumber(raw);
    const out = host.querySelector('[data-result]');
    if (!Number.isFinite(g)) { out.textContent = 'Bitte zuerst eine Zahl schätzen.'; return; }
    const a = getActual(); if (!a) return;
    const signOk = Math.sign(g) === Math.sign(a.value), within50 = a.value !== 0 && Math.abs(g - a.value) <= 0.5 * Math.abs(a.value);
    const cal = readCal(); cal.push({ topic, date: new Date().toISOString().slice(0, 10), guess: g, actual: a.value, signOk, within50 }); writeCal(cal);
    out.innerHTML = `<b>${esc(a.label)}: ${f(a.value, 1)} ${esc(unit)}</b> – dein Tipp ${f(g, 1)} ${esc(unit)}: Vorzeichen ${signOk ? '<span class="pos">richtig</span>' : '<span class="neg">falsch</span>'}, ${within50 ? 'Größenordnung getroffen (±50 %)' : 'Größenordnung daneben'}. Frage dich: Welche Annahme hat mich in die Irre geführt?`;
    renderLog();
  };
  host.querySelector('[data-clear]').onclick = () => { writeCal(readCal().filter((e) => e.topic !== topic)); renderLog(); };
  renderLog();
}

// ---------- CSRBB ----------
function csParams() { return C.paramsAt(D, D.dates.at(-1)); }
function renderCs() {
  if (!D) return;
  const P = csParams();
  const sel = $('csScen');
  if (!sel.options.length) { S.SPREAD_SCENARIOS.forEach((s) => sel.add(new Option(s.name, s.id))); sel.add(new Option('Eigene Schocks', 'custom')); }
  sel.value = X.cs.scen;
  $('csT1').value = X.cs.tier1;
  const ev = S.evaluateCsrbb(P, { notional: X.cs.notional, spread: X.cs.spread }, { shocks: X.cs.shocks }, { tier1: X.cs.tier1 });
  const lin = ev.linear, conv = ev.total.dPv - lin;
  $('csKpis').innerHTML = `
    <div class="kpi"><div class="l">Portfolio (Beispiel)</div><div class="v">${f(ev.total.notional, 0)} Mio.</div><div class="s">Barwert ${f(ev.total.pv0, 1)} Mio. €</div></div>
    <div class="kpi"><div class="l">CS01 gesamt</div><div class="v ${cls(ev.total.cs01)}">${f(ev.total.cs01, 3)} Mio.</div><div class="s">ΔPV je +1 bp Spread</div></div>
    <div class="kpi"><div class="l">ΔPV im Szenario</div><div class="v ${cls(ev.total.dPv)}">${f(ev.total.dPv, 2)} Mio.</div><div class="s">davon Konvexität ${f(conv, 2)} Mio. (lin. ${f(lin, 2)})</div></div>
    <div class="kpi"><div class="l">ΔPV / Tier 1 (Beispiel)</div><div class="v ${cls(ev.dPvT1 || 0)}">${ev.dPvT1 == null ? '–' : pc(ev.dPvT1)}</div><div class="s">Kernkapital ${f(X.cs.tier1, 0)} Mio. €</div></div>`;
  $('csShockTbl').innerHTML = `<thead><tr><th>Rating</th><th class="num">Schock (bp)</th></tr></thead><tbody>` +
    S.RATINGS.map((r) => `<tr><td>${r}</td><td class="num"><input type="text" inputmode="decimal" data-csr="${r}" value="${X.cs.shocks[r]}" size="6" aria-label="Spread-Schock ${r}"></td></tr>`).join('') + '</tbody>';
  $('csChart').innerHTML = barChart({ labels: S.RATINGS, values: ev.byRating.map((r) => r.dPv), yLabel: 'ΔPV (Mio. €)', fmt: (v) => f(v, 1), title: 'ΔPV je Rating' });
  const head = `<thead><tr><th>Rating</th><th>Bucket</th><th class="num">Nominal</th><th class="num">Spread (bp)</th><th class="num">Schock (bp)</th><th class="num">CS01</th><th class="num">ΔPV</th></tr></thead>`;
  const rows = ev.rows.map((r) => `<tr><td>${r.rating}</td><td>${r.bucket}</td><td class="num"><input type="text" inputmode="decimal" data-csn="${r.rating}|${r.bucket}" value="${r.notional}" size="5" aria-label="Nominal ${r.rating} ${r.bucket}"></td><td class="num">${f(r.spread, 0)}</td><td class="num">${f(r.dS, 0)}</td><td class="num ${cls(r.cs01)}">${f(r.cs01, 4)}</td><td class="num ${cls(r.dPv)}">${f(r.dPv, 2)}</td></tr>`).join('');
  const sub = ev.byRating.map((r) => `<tr class="sub"><td colspan="2"><b>Σ ${r.key}</b></td><td class="num">${f(r.notional, 0)}</td><td></td><td></td><td class="num">${f(r.cs01, 4)}</td><td class="num ${cls(r.dPv)}">${f(r.dPv, 2)}</td></tr>`).join('');
  const bk = ev.byBucket.map((r) => `<tr class="sub"><td colspan="2"><b>Σ Bucket ${r.key}</b></td><td class="num">${f(r.notional, 0)}</td><td></td><td></td><td class="num">${f(r.cs01, 4)}</td><td class="num ${cls(r.dPv)}">${f(r.dPv, 2)}</td></tr>`).join('');
  $('csTable').innerHTML = head + `<tbody>${rows}${sub}${bk}</tbody><tfoot><tr><td colspan="2">Summe</td><td class="num">${f(ev.total.notional, 0)}</td><td></td><td></td><td class="num">${f(ev.total.cs01, 4)}</td><td class="num ${cls(ev.total.dPv)}">${f(ev.total.dPv, 2)}</td></tr></tfoot>`;
  predictCard('csPredict', 'csrbb', 'Schätze ΔPV des gesamten Portfolios (Mio. €) im gewählten Spread-Szenario – Vorzeichen und Größenordnung. Hinweis: Nominal ≈ 510 Mio., Ø-Spreadduration etwa 4–5 Jahre.', () => { const e = S.evaluateCsrbb(csParams(), { notional: X.cs.notional, spread: X.cs.spread }, { shocks: X.cs.shocks }, { tier1: X.cs.tier1 }); return { value: e.total.dPv, label: 'ΔPV gesamt' }; }, 'Mio. €');
}

// ---------- ΔEVE / ΔNII ----------
const TYPES = { bullet: 'endfällig', annuity: 'Annuität', float: 'variabel', nmd: 'NMD' };
function evalBook() { return I.evaluateBook(X.book, csParams(), { floor: X.floor, tier1: X.book.tier1, sotEve: X.sotE / 100, sotNii: X.sotN / 100 }); }
function renderEve() {
  if (!D) return;
  const P = csParams(); const R = evalBook();
  $('evT1').value = X.book.tier1; $('evSotE').value = X.sotE; $('evSotN').value = X.sotN; $('evFloor').checked = X.floor;
  const pv01 = I.evePv01(X.book, P);
  $('evKpis').innerHTML = `
    <div class="kpi"><div class="l">EVE heute (ohne Eigenkapital)</div><div class="v">${f(R.base.eve, 1)} Mio.</div><div class="s">Aktiva ${f(R.base.assets, 0)} − Passiva ${f(R.base.liabilities, 0)}</div></div>
    <div class="kpi"><div class="l">Schlechtester ΔEVE</div><div class="v ${cls(R.worstEve.dEve)}">${f(R.worstEve.dEve, 1)} Mio.</div><div class="s">${esc(R.worstEve.short)} · ${pc(R.eveRatio)} T1 (Schwelle −${X.sotE} %)</div></div>
    <div class="kpi"><div class="l">Schlechtester ΔNII (parallel)</div><div class="v ${cls(R.worstNii.dNii)}">${f(R.worstNii.dNii, 2)} Mio.</div><div class="s">${esc(R.worstNii.short)} · ${pc(R.niiRatio, 2)} T1 (Schwelle −${X.sotN} %) · NII heute ${f(R.nii0, 1)} Mio.</div></div>
    <div class="kpi"><div class="l">EVE-PV01</div><div class="v ${cls(pv01)}">${f(pv01, 3)} Mio.</div><div class="s">ΔEVE je +1 bp parallel</div></div>`;
  const pill = $('evPill'); const bad = R.eveOutlier || R.niiOutlier;
  pill.textContent = bad ? `Ausreißer: ${[R.eveOutlier && 'EVE', R.niiOutlier && 'NII'].filter(Boolean).join(' + ')}` : 'SOT bestanden (EVE & NII)'; pill.className = 'pill' + (bad ? ' bad' : '');
  const lim = -X.sotE / 100;
  $('evTable').innerHTML = `<thead><tr><th>Szenario</th><th class="num">ΔEVE (Mio. €)</th><th class="num">ΔEVE / T1</th><th class="num">ΔNII 12M</th><th class="num">ΔNII / T1</th><th>Test</th></tr></thead><tbody>` +
    R.scenarios.map((s) => { const eveBad = s.dEveT1 < lim; const niiBad = s.parallel && s.dNii / R.tier1 < -X.sotN / 100;
      return `<tr class="${s === R.worstEve ? 'worst' : ''}"><td>${esc(s.name)}</td><td class="num ${cls(s.dEve)}"><b>${f(s.dEve, 1)}</b></td><td class="num ${cls(s.dEveT1)}">${pc(s.dEveT1)}</td><td class="num ${cls(s.dNii)}">${f(s.dNii, 2)}</td><td class="num">${s.parallel ? pc(s.dNii / R.tier1, 2) : '<span class="muted">–</span>'}</td><td>${eveBad ? '<span class="neg">EVE ✗</span> ' : '<span class="pos">EVE ✓</span> '}${s.parallel ? (niiBad ? '<span class="neg">NII ✗</span>' : '<span class="pos">NII ✓</span>') : ''}</td></tr>`; }).join('') + '</tbody>';
  $('evChart').innerHTML = barChart({ labels: R.scenarios.map((s) => s.short), values: R.scenarios.map((s) => s.dEveT1 * 100), yLabel: 'ΔEVE / Tier 1 (%)', fmt: (v) => f(v, 1) + ' %', title: 'ΔEVE/T1', colorFn: (v) => (v < lim * 100 ? 'var(--neg)' : v < 0 ? 'var(--warn)' : 'var(--pos)') });
  $('evBook').innerHTML = `<thead><tr><th>Position</th><th>A/P</th><th>Typ</th><th class="num">Betrag</th><th class="num">Satz %</th><th class="num">Laufzeit J. / Reset M.</th></tr></thead><tbody>` +
    X.book.positions.map((p, i) => `<tr><td>${esc(p.name)}</td><td>${p.side === 'A' ? 'Aktiva' : 'Passiva'}</td><td>${TYPES[p.type]}</td>` +
      `<td class="num"><input type="text" inputmode="decimal" data-bk="${i}|amount" value="${p.amount}" size="5"></td><td class="num"><input type="text" inputmode="decimal" data-bk="${i}|rate" value="${p.rate}" size="4"></td>` +
      `<td class="num">${p.type === 'float' ? `<input type="text" inputmode="decimal" data-bk="${i}|reset" value="${p.reset}" size="3">` : p.type === 'nmd' ? `Ø <input type="text" inputmode="decimal" data-bk="${i}|avg" value="${p.avg}" size="3"> (≤ 5)` : `<input type="text" inputmode="decimal" data-bk="${i}|term" value="${p.term}" size="3">`}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td>Aktiva / Passiva (ohne EK)</td><td colspan="2"></td><td class="num" colspan="3">${f(C.sum(X.book.positions.filter((p) => p.side === 'A'), (p) => p.amount), 0)} / ${f(C.sum(X.book.positions.filter((p) => p.side === 'L'), (p) => p.amount), 0)}</td></tr></tfoot>`;
  predictCard('evPredict', 'eve', 'Schätze ΔEVE (Mio. €) im Szenario „Paralleler Aufwärtsschock“ (+200 bp): Vorzeichen? Größenordnung? Tipp: Wer hält mehr langlaufende Festzins-Aktiva als Passiva?', () => { const s = evalBook().scenarios.find((x) => x.id === 'parallel_up'); return { value: s.dEve, label: 'ΔEVE parallel auf' }; }, 'Mio. €');
}

// ---------- Backtest ----------
const MCOL = { rw: 'var(--c3)', dns_rw: 'var(--c4)', dns_ar1: 'var(--c1)', nss_ar1: 'var(--c2)' };
function renderBt() {
  if (!hist) return;
  const res = B.runBacktest(hist, { from: X.bt.from || null });
  const h = Number(X.bt.h);
  $('btMeta').textContent = `Monatsenden ${hist.meta.from.slice(0, 7)} bis ${hist.meta.latest.slice(0, 7)} (${hist.meta.n} Monate, aus ${hist.meta.nDaily} Handelstagen), Quelle ${hist.meta.dataset}`;
  $('btInfo').textContent = `Prognoseursprünge ${res.firstOrigin} … ${res.lastOrigin}; n = ${res.nByH[h]} (Horizont ${h} M.)`;
  const idx = res.tenors.map((_, i) => i);
  $('btChart').innerHTML = lineChart({
    series: B.MODELS.map((m) => ({ name: ({ rw: 'RW', dns_rw: 'NS fix', dns_ar1: 'DNS-AR1', nss_ar1: 'NSS-AR1' })[m.id], color: MCOL[m.id], dash: m.id === 'rw', points: idx.map((j) => [j, res.rows.find((r) => r.model === m.id && r.h === h && r.tenor === res.tenors[j]).rmse]) })),
    xTicks: idx.map((j) => ({ v: j, label: res.tenors[j] })), yLabel: 'RMSE (bp)', yFmt: (v) => f(v, 0), title: 'RMSE', xRange: [0, idx.length - 1],
  });
  $('btRel').innerHTML = `<thead><tr><th>Modell</th>${res.horizons.map((x) => `<th class="num">${x} M.</th>`).join('')}</tr></thead><tbody>` +
    B.MODELS.filter((m) => m.id !== 'rw').map((m) => `<tr><td>${esc(m.name)}</td>${res.horizons.map((x) => { const v = res.avgRel[`${m.id}|${x}`]; return `<td class="num ${v < 1 ? 'pos' : 'neg'}"><b>${f(v, 3)}</b></td>`; }).join('')}</tr>`).join('') + '</tbody>';
  $('btTable').innerHTML = `<caption class="muted small" style="text-align:left">RMSE in bp, Horizont ${h} Monate</caption><thead><tr><th>Modell</th>${res.tenors.map((t) => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>` +
    B.MODELS.map((m) => `<tr><td>${esc(m.name)}</td>${res.tenors.map((t) => `<td class="num">${f(res.rows.find((r) => r.model === m.id && r.h === h && r.tenor === t).rmse, 1)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  $('btHor').innerHTML = `<caption class="muted small" style="text-align:left">RMSE in bp nach Horizont (Ø über alle Laufzeiten)</caption><thead><tr><th>Modell</th>${res.horizons.map((x) => `<th class="num">${x} M.</th>`).join('')}</tr></thead><tbody>` +
    B.MODELS.map((m) => `<tr><td>${esc(m.name)}</td>${res.horizons.map((x) => { const r = res.rows.filter((q) => q.model === m.id && q.h === x); return `<td class="num">${f(Math.sqrt(C.sum(r, (q) => q.rmse * q.rmse) / r.length), 1)}</td>`; }).join('')}</tr>`).join('') + '</tbody>';
  $('btModels').innerHTML = B.MODELS.map((m) => `<b>${esc(m.name)}:</b> ${esc(m.desc)}`).join(' · ') + ` · λ = ${B.LAMBDA_M} je Monat (Diebold/Li). Kein Modell wurde auf der Testperiode optimiert.`;
}
async function loadHist() {
  if (hist) return;
  try { const r = await fetch('./data/history.json'); if (!r.ok) throw new Error('HTTP ' + r.status); hist = await r.json(); }
  catch (e) { $('btInfo').textContent = 'Historie nicht ladbar: ' + e.message; return; }
  renderBt();
}

// ---------- Guide ----------
async function loadGuide() {
  if (guideLoaded) return; guideLoaded = true;
  try { const r = await fetch('./src/guide.md'); if (!r.ok) throw new Error('HTTP ' + r.status); $('guideBody').innerHTML = renderMarkdown(await r.text()); if (window.renderMathInElement) renderMathInElement($('guideBody'), { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false }); }
  catch (e) { guideLoaded = false; $('guideBody').textContent = 'Guide nicht ladbar: ' + e.message; }
}

// ---------- Verdrahtung ----------
export function initExtra(h) {
  hooks = h;
  $('csScen').addEventListener('change', (e) => { X.cs.scen = e.target.value; const sc = S.SPREAD_SCENARIOS.find((s) => s.id === e.target.value); if (sc) X.cs.shocks = clone(sc.shocks); save(); renderCs(); });
  $('csT1').addEventListener('change', (e) => { X.cs.tier1 = num(e.target.value) || 1; save(); renderCs(); });
  $('csReset').onclick = () => { Object.assign(X.cs, { notional: clone(S.EXAMPLE_NOTIONAL), spread: clone(S.EXAMPLE_SPREAD), scen: 'mild', shocks: clone(S.SPREAD_SCENARIOS[0].shocks), tier1: 150 }); save(); renderCs(); };
  $('csShockTbl').addEventListener('change', (e) => { const r = e.target.dataset.csr; if (!r) return; X.cs.shocks[r] = num(e.target.value); X.cs.scen = 'custom'; save(); renderCs(); });
  $('csTable').addEventListener('change', (e) => { const k = e.target.dataset.csn; if (!k) return; const [r, b] = k.split('|'); X.cs.notional[r][b] = Math.max(0, num(e.target.value)); save(); renderCs(); });
  $('evT1').addEventListener('change', (e) => { X.book.tier1 = num(e.target.value) || 1; save(); renderEve(); });
  $('evSotE').addEventListener('change', (e) => { X.sotE = num(e.target.value); save(); renderEve(); });
  $('evSotN').addEventListener('change', (e) => { X.sotN = num(e.target.value); save(); renderEve(); });
  $('evFloor').addEventListener('change', (e) => { X.floor = e.target.checked; save(); renderEve(); });
  $('evReset').onclick = () => { X.book = clone(I.EXAMPLE_BOOK); save(); renderEve(); };
  $('evBook').addEventListener('change', (e) => { const k = e.target.dataset.bk; if (!k) return; const [i, fld] = k.split('|'); X.book.positions[i][fld] = num(e.target.value); save(); renderEve(); });
  $('evToKr').onclick = () => { const kr = I.eveKeyRates(X.book, csParams()); hooks.applyRows?.(kr.map((k) => ({ label: k.label, kr01: Math.round(k.kr01 * 1e6), gamma: 0 })), 'EVE-KR01 (Beispielbuch, synthetisch)'); };
  $('btFrom').addEventListener('change', (e) => { X.bt.from = e.target.value; save(); renderBt(); });
  $('btH').addEventListener('change', (e) => { X.bt.h = e.target.value; save(); renderBt(); });
  $('btFrom').value = X.bt.from; $('btH').value = X.bt.h;
  for (const [id, fn] of [['tab-backtest', loadHist], ['tab-guide', loadGuide]]) $(id).addEventListener('click', fn);
  const hash = location.hash.slice(1); if (hash === 'backtest') loadHist(); if (hash === 'guide') loadGuide();
}
export function renderExtra(curve) { D = curve; if (!D) return; renderCs(); renderEve(); }
export const __X = X;
