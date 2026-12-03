import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../src/core.js';
import * as I from '../src/irrbb.js';
import * as S from '../src/csrbb.js';
import * as B from '../src/backtest.js';
import { renderMarkdown } from '../src/md.js';

const curve = JSON.parse(readFileSync(new URL('../data/curve.json', import.meta.url)));
const hist = JSON.parse(readFileSync(new URL('../data/history.json', import.meta.url)));
const P = C.paramsAt(curve, curve.dates.at(-1));
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const book = (positions, tier1 = 100) => ({ tier1, positions });
const pos = (o) => ({ id: 'x', name: 'x', rate: 3, ...o });

// ---------- ΔEVE ----------
test('ΔEVE: Festzins-Aktivum verliert bei Zinsanstieg, gewinnt bei Rückgang', () => {
  const b = book([pos({ side: 'A', type: 'bullet', amount: 100, term: 10 })]);
  const r = I.evaluateBook(b, P);
  const s = (id) => r.scenarios.find((x) => x.id === id);
  assert.ok(s('parallel_up').dEve < 0);
  assert.ok(s('parallel_down').dEve > 0);
  assert.ok(s('short_up').dEve < 0 && s('short_down').dEve > 0);
  assert.ok(s('steepener').dEve < 0, 'Steepener hebt die langen Zinsen');
});
test('ΔEVE: Festzins-Passivum hat umgekehrtes Vorzeichen (gleiche Größe wie Aktivum)', () => {
  const a = I.evaluateBook(book([pos({ side: 'A', type: 'bullet', amount: 100, term: 7 })]), P);
  const l = I.evaluateBook(book([pos({ side: 'L', type: 'bullet', amount: 100, term: 7 })]), P);
  a.scenarios.forEach((s, i) => near(s.dEve, -l.scenarios[i].dEve, 1e-9));
});
test('ΔEVE: Beispielbuch – parallel auf negativ, parallel ab positiv; SOT-Logik', () => {
  const r = I.evaluateBook(I.EXAMPLE_BOOK, P);
  assert.ok(r.scenarios.find((s) => s.id === 'parallel_up').dEve < 0);
  assert.ok(r.scenarios.find((s) => s.id === 'parallel_down').dEve > 0);
  assert.equal(r.worstEve.dEve, Math.min(...r.scenarios.map((s) => s.dEve)));
  near(r.eveRatio, r.worstEve.dEve / I.EXAMPLE_BOOK.tier1);
  assert.equal(I.evaluateBook(I.EXAMPLE_BOOK, P, { tier1: 1 }).eveOutlier, true);
  assert.equal(I.evaluateBook(I.EXAMPLE_BOOK, P, { tier1: 1e6 }).eveOutlier, false);
  assert.equal(r.eveOutlier, r.eveRatio < -I.SOT_EVE);
});
test('EVE: Nullschock = Basis; Barwert float ≈ Nominal', () => {
  const b = book([pos({ side: 'A', type: 'float', amount: 100, reset: 3, rate: svensson3m() })]);
  const e0 = I.eve(b, P, null).eve;
  near(e0, I.eve(b, P, null, true, () => 0).eve);
  assert.ok(Math.abs(e0 - 100) < 0.5, 'variable Position hat ≈ Nennwert, ist ' + e0);
});
function svensson3m() { return C.svensson(P, 0.25); }
test('Cashflows: NMD Ø-Laufzeit gedeckelt auf 5 Jahre, Summe = Betrag', () => {
  const p = pos({ side: 'L', type: 'nmd', amount: 100, core: 0.6, avg: 9 });
  const cf = I.cashflows(p);
  near(C.sum(cf, (x) => x.cf), 100, 1e-9);
  const core = cf.filter((x) => x.t >= 1);
  near(C.sum(core, (x) => x.t * x.cf) / C.sum(core, (x) => x.cf), 5, 1e-9);
});
test('Cashflows: Annuität tilgt vollständig (Barwert bei eigenem Zins ≈ Nennwert)', () => {
  const p = pos({ side: 'A', type: 'annuity', amount: 100, rate: 3, term: 10 });
  const cf = I.cashflows(p);
  near(C.sum(cf, (c) => c.cf / Math.pow(1.03, c.t)), 100, 1e-9);
});
test('Cashflows: endfälliger Bond – Kupons + Rückzahlung', () => {
  const cf = I.cashflows(pos({ side: 'A', type: 'bullet', amount: 100, rate: 4, term: 3 }));
  assert.equal(cf.length, 3);
  near(cf[0].cf, 4); near(cf[2].cf, 104);
});

// ---------- PV01-Konsistenz ----------
test('Dreiecksgewichte bilden eine Partition der Eins', () => {
  const ks = C.DEFAULT_TENORS.map(C.parseTenor);
  for (const t of [0.01, 0.25, 0.9, 1, 2.5, 6, 10, 12.3, 29, 30, 45]) near(C.sum(I.hatWeights(ks, t)), 1, 1e-12);
});
test('Σ EVE-KR01 = EVE-PV01 (bis auf Konvexität < 0,5 %)', () => {
  const kr = I.eveKeyRates(I.EXAMPLE_BOOK, P);
  const sumKr = C.sum(kr, (k) => k.kr01), pv01 = I.evePv01(I.EXAMPLE_BOOK, P);
  assert.ok(Math.abs(sumKr - pv01) <= 0.005 * Math.abs(pv01), `${sumKr} vs ${pv01}`);
});
test('PV01 einer Nullkupon-Position: ≈ −D·PV·1bp, Σ KR01 stimmt', () => {
  const b = book([pos({ side: 'A', type: 'bullet', amount: 100, term: 5, rate: 0 })]);
  const pv0 = I.pv(b.positions[0], P);
  near(I.evePv01(b, P), -5 * pv0 * 1e-4, 2e-4 * pv0 * 1e-2 + 1e-6);
  const kr = I.eveKeyRates(b, P);
  near(kr.find((k) => k.label === '5Y').kr01, I.evePv01(b, P), 1e-9);
});
test('Szenarien: Summe KR01·Schock ≈ ΔPV (lineare Näherung vs. volle Bewertung, kleiner Schock)', () => {
  const b = book([pos({ side: 'A', type: 'bullet', amount: 100, term: 8, rate: 3 })]);
  const full = I.eve(b, P, null, false, () => 10).eve - I.eve(b, P).eve;
  const lin = 10 * I.evePv01(b, P);
  assert.ok(Math.abs(full - lin) < 0.01 * Math.abs(lin));
});

// ---------- ΔNII ----------
test('ΔNII: variable Aktiva gewinnen bei Zinsanstieg, variable Passiva verlieren', () => {
  const a = I.deltaNII(book([pos({ side: 'A', type: 'float', amount: 100, reset: 3 })]), P, 'parallel_up');
  const l = I.deltaNII(book([pos({ side: 'L', type: 'float', amount: 100, reset: 3 })]), P, 'parallel_up');
  assert.ok(a > 0 && l < 0); near(a, -l, 1e-12);
  // 200 bp · 100 · (1 − 0,25)
  near(a, 100 * 0.02 * 0.75, 1e-9);
});
test('ΔNII: Festzins mit Laufzeit > 12M unverändert; NMD-Zins nicht unter 0', () => {
  assert.equal(I.deltaNII(book([pos({ side: 'A', type: 'bullet', amount: 100, term: 5 })]), P, 'parallel_up'), 0);
  const nmd = pos({ side: 'L', type: 'nmd', amount: 100, rate: 0.3, core: 0.5, avg: 3, beta: 1 });
  const d = I.deltaNII(book([nmd]), P, 'parallel_down', false);
  // Zinsaufwand sinkt höchstens auf 0: Δ Aufwand = −0,3 % · 100 = −0,3 → ΔNII = +0,3
  near(d, 0.3, 1e-9);
});
test('ΔNII/NII-SOT: nur Parallelszenarien zählen', () => {
  const r = I.evaluateBook(I.EXAMPLE_BOOK, P);
  assert.ok(r.worstNii.parallel);
  assert.equal(r.niiOutlier, r.niiRatio < -I.SOT_NII);
});

// ---------- CSRBB ----------
const pf = { notional: S.EXAMPLE_NOTIONAL, spread: S.EXAMPLE_SPREAD };
test('CSRBB: CS01 negativ für Long-Positionen; Summe je Rating = Gesamt', () => {
  const e = S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[0]);
  assert.ok(e.rows.every((r) => r.cs01 < 0));
  near(C.sum(e.byRating, (r) => r.cs01), e.total.cs01, 1e-12);
  near(C.sum(e.byBucket, (r) => r.dPv), e.total.dPv, 1e-12);
  near(C.sum(e.byRating, (r) => r.notional), e.total.notional, 1e-12);
});
test('CSRBB: Ausweitung → Verlust, Einengung → Gewinn, Nullschock → 0', () => {
  assert.ok(S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[0]).total.dPv < 0);
  assert.ok(S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[2]).total.dPv > 0);
  near(S.evaluateCsrbb(P, pf, { shocks: {} }).total.dPv, 0, 1e-12);
});
test('CSRBB: Konvexität – voller ΔPV ist bei Ausweitung weniger negativ als linear; Näherung gut bei 1 bp', () => {
  const e = S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[1]);
  assert.ok(e.total.dPv > e.linear);
  const one = S.evaluateCsrbb(P, pf, { shocks: Object.fromEntries(S.RATINGS.map((r) => [r, 1])) }, { factors: { '2Y': 1, '5Y': 1, '10Y': 1 } });
  near(one.total.dPv, one.total.cs01, 1e-9);
});
test('CSRBB: Spread wird bei 0 bp gekappt; Stress ≈ 2× moderat (linear)', () => {
  const v = S.positionValue(P, 100, 5, 20, -100);
  near(v.effShock, -20, 1e-12);
  const m = S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[0]).linear, st = S.evaluateCsrbb(P, pf, S.SPREAD_SCENARIOS[1]).linear;
  near(st / m, 2, 1e-9);
});
test('CSRBB: Anleihe mit Kupon = Spot+Spread notiert nahe pari', () => {
  const p = S.bondPrice(P, 5, C.svensson(P, 5) + 1, 100);
  assert.ok(p > 95 && p < 105, 'Preis ' + p);
});
test('CSRBB: CS01 wächst mit der Laufzeit', () => {
  const a = S.positionValue(P, 100, 2, 50, 0).cs01, b = S.positionValue(P, 100, 10, 50, 0).cs01;
  assert.ok(b < a && a < 0);
});

// ---------- Backtest ----------
test('OLS: exakte Lösung bekannter Gleichungen', () => {
  const X = [[1, 1], [1, 2], [1, 3], [1, 4]]; const y = X.map(([a, x]) => 2 + 3 * x);
  const [a, b] = B.ols(X, y); near(a, 2, 1e-9); near(b, 3, 1e-9);
});
test('Nelson-Siegel: Ladungen und exakter Rückgewinn der Faktoren', () => {
  const L = B.nsLoadings(1e-6); near(L[1], 1, 1e-4); near(L[2], 0, 1e-4);
  const long = B.nsLoadings(1e5); near(long[1], 0, 1e-3);
  const taus = [3, 6, 12, 24, 36, 60, 84, 120, 180, 240, 360]; const beta = [4, -1.5, 2];
  const fit = B.fitNS(taus, taus.map((t) => B.nsYield(beta, t)));
  fit.forEach((v, i) => near(v, beta[i], 1e-8));
});
test('Backtest: Random Walk – Handrechnung für einen Punkt (10Y, 12 M.)', () => {
  const r = B.runBacktest(hist, { horizons: [12], models: ['rw'] });
  const y = hist.yields['10Y']; let s = 0, n = 0;
  for (let t = B.MIN_TRAIN; t + 12 <= y.length - 1; t++) { s += ((y[t] - y[t + 12]) * 100) ** 2; n++; }
  const row = r.rows.find((x) => x.tenor === '10Y');
  near(row.rmse, Math.sqrt(s / n), 1e-9); assert.equal(row.n, n);
});
test('Backtest: Konstante Zeitreihe → RMSE 0 für RW; AR(1)-Prognose reproduziert Konstante', () => {
  assert.equal(B.arForecast([1, 2, 3, 4, 5, 6, 7], 6, 1), 8); // perfekte Gerade a=1,b=1
  const H = { dates: Array.from({ length: 100 }, (_, i) => i), tenors: ['1Y', '2Y', '5Y', '10Y'], yields: { '1Y': new Array(100).fill(2), '2Y': new Array(100).fill(2.4), '5Y': new Array(100).fill(3), '10Y': new Array(100).fill(3.5) }, params: { BETA0: new Array(100).fill(3), BETA1: new Array(100).fill(-1), BETA2: new Array(100).fill(0), BETA3: new Array(100).fill(0), TAU1: new Array(100).fill(1.5), TAU2: new Array(100).fill(5) } };
  const r = B.runBacktest(H, { horizons: [3], models: ['rw'] });
  r.rows.forEach((x) => near(x.rmse, 0, 1e-12));
});
test('Backtest: Struktur, Stichprobenumfang, Verhältnisse endlich und positiv', () => {
  const r = B.runBacktest(hist);
  assert.equal(r.rows.length, B.MODELS.length * B.HORIZONS.length * hist.tenors.length);
  assert.ok(r.relative.every((x) => Number.isFinite(x.ratio) && x.ratio > 0));
  assert.equal(r.nByH[12], hist.dates.length - B.MIN_TRAIN - 12);
  const sub = B.runBacktest(hist, { from: '2022-01-01' });
  assert.ok(sub.nByH[12] < r.nByH[12] && sub.firstOrigin >= '2022-01-01');
});
test('Backtest: NS-Querschnittsfit ist gut (RMSE < 25 bp je Laufzeit)', () => {
  B.fitErrors(hist).forEach((e) => assert.ok(e.rmse < 25, e.tenor + ' ' + e.rmse));
});

// ---------- Historie / echte Daten ----------
test('History: aufsteigend, Längen konsistent, SR_10Y = Svensson(EZB-Parameter) (Quellenabgleich)', () => {
  const n = hist.dates.length;
  for (let i = 1; i < n; i++) assert.ok(hist.dates[i] > hist.dates[i - 1]);
  for (const t of hist.tenors) assert.equal(hist.yields[t].length, n);
  for (const i of [0, 50, 120, n - 1]) {
    const p = Object.fromEntries(C.PARAM_KEYS.map((k) => [k, hist.params[k][i]]));
    for (const t of ['2Y', '10Y', '30Y']) near(C.svensson(p, C.parseTenor(t)), hist.yields[t][i], 2e-3);
  }
  assert.ok(hist.meta.from <= '2004-12-31' && n > 250);
});

// ---------- Guide ----------
test('Guide: enthält alle Module, Schätzen-vor-Aufdecken, Mischübungen, Kalibrierungslog', () => {
  const md = readFileSync(new URL('../src/guide.md', import.meta.url), 'utf8');
  for (const k of ['Modul A', 'Modul B', 'Modul C', 'Modul D', 'Mischübungen', 'Kalibrierungslog', 'Schätzen', 'Lösung A1', 'Lösung C1', 'Lösung D1', 'Lösung M1']) assert.ok(md.includes(k), k);
  assert.ok((md.match(/<details>/g) || []).length >= 12);
  assert.equal((md.match(/<details>/g) || []).length, (md.match(/<\/details>/g) || []).length);
});
test('Markdown-Renderer: Überschrift, Liste, Tabelle, Escape', () => {
  const h = renderMarkdown('## Titel\n\n- a\n- **b**\n\n| x | y |\n|---|---|\n| 1 | <script> |\n\n<details>\n<summary>S</summary>\nText\n</details>');
  assert.match(h, /<h3 id="g-titel">Titel<\/h3>/); assert.match(h, /<li><b>b<\/b><\/li>/);
  assert.match(h, /&lt;script&gt;/); assert.ok(!h.includes('<script>')); assert.match(h, /<details>/);
});
