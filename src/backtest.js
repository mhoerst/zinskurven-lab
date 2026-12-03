// Prognose-Backtest für die Zinsstrukturkurve: Random Walk vs. dynamisches Nelson-Siegel (Diebold-Li) vs. Svensson-AR(1).
// Reiner Rechenkern ohne DOM. Daten: data/history.json (EZB, Monatsenden, Spotraten in Prozent).
import { parseTenor, svensson } from './core.js';

export const HORIZONS = [1, 3, 6, 12]; // Monate
export const LAMBDA_M = 0.0609;        // Diebold/Li (2006): λ = 0,0609 je Monat (Maximum der Krümmungsladung bei 30 Monaten)
export const MIN_TRAIN = 60;           // Monate Trainingsfenster vor der ersten Prognose (expandierend)
export const MODELS = [
  { id: 'rw', name: 'Random Walk', desc: 'Prognose = heutige Spotrate (Benchmark)' },
  { id: 'dns_rw', name: 'NS · Faktoren konstant', desc: 'Nelson-Siegel-Fit heute, β bleiben konstant (glättet Rauschen, keine Dynamik)' },
  { id: 'dns_ar1', name: 'Dynamisches NS (AR(1))', desc: 'Diebold-Li: β₀–β₂ aus Fit, je Faktor direkte AR(1)-Regression über Horizont h' },
  { id: 'nss_ar1', name: 'Svensson-AR(1)', desc: 'EZB-Parameter β₀–β₃, τ₁/τ₂ konstant, je β direkte AR(1)-Regression' },
];

/** Ladungen Nelson-Siegel (Diebold-Li) für Laufzeit in Monaten. */
export function nsLoadings(tauM, lambda = LAMBDA_M) {
  const x = lambda * tauM, e = Math.exp(-x);
  const f1 = (1 - e) / x;
  return [1, f1, f1 - e];
}
export function nsYield(beta, tauM, lambda = LAMBDA_M) {
  const L = nsLoadings(tauM, lambda);
  return beta[0] * L[0] + beta[1] * L[1] + beta[2] * L[2];
}

/** Kleinste Quadrate y = X b (Normalgleichungen, Gauß mit Pivotisierung). */
export function ols(X, y) {
  const k = X[0].length;
  const A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (let r = 0; r < X.length; r++) for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += X[r][i] * X[r][j]; A[i][k] += X[r][i] * y[r]; }
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('Singuläres Gleichungssystem');
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((row, i) => row[k] / row[i]);
}

/** NS-Querschnittsfit (β₀,β₁,β₂) an die Spotraten eines Monats. */
export function fitNS(tenorsM, ys, lambda = LAMBDA_M) {
  return ols(tenorsM.map((m) => nsLoadings(m, lambda)), ys);
}

/** AR(1) direkt: x_{t+h} = a + b x_t, Schätzung auf Paaren (s, s+h) mit s+h ≤ t. */
export function arForecast(series, t, h) {
  const xs = [], ys = [];
  for (let s = 0; s + h <= t; s++) { xs.push([1, series[s]]); ys.push(series[s + h]); }
  try { const [a, b] = ols(xs, ys); return a + b * series[t]; }
  catch { return series[t]; } // degenerierte Reihe (konstant) → Random Walk
}

/** Aufbereitung: Laufzeiten in Monaten, Beta-Reihen. */
export function prepare(H, lambda = LAMBDA_M) {
  const tenors = H.tenors;
  const tauM = tenors.map((t) => parseTenor(t) * 12);
  const n = H.dates.length;
  const ns = Array.from({ length: 3 }, () => new Array(n));
  for (let i = 0; i < n; i++) {
    const b = fitNS(tauM, tenors.map((t) => H.yields[t][i]), lambda);
    for (let k = 0; k < 3; k++) ns[k][i] = b[k];
  }
  return { tenors, tauM, years: tauM.map((m) => m / 12), n, ns };
}

/**
 * Backtest. Rückgabe: { rows:[{model,h,tenor,rmse,mae,n}], n:{h:Anzahl}, relative, avgRel, firstOrigin, lastOrigin }
 * Fehler = Prognose − Realisierung, in Basispunkten. Ursprung t ≥ MIN_TRAIN, Ziel t+h ≤ n−1.
 * from (ISO) schränkt die Auswertungsperiode der Ursprünge ein (Training bleibt expandierend ab Beginn).
 */
export function runBacktest(H, { horizons = HORIZONS, models = MODELS.map((m) => m.id), from = null, to = null, minTrain = MIN_TRAIN, lambda = LAMBDA_M } = {}) {
  const P = prepare(H, lambda);
  const err = {}; // key model|h|j -> [errors bp]
  const push = (m, h, j, e) => { (err[`${m}|${h}|${j}`] ||= []).push(e); };
  const origins = {};
  for (const h of horizons) {
    for (let t = minTrain; t + h <= P.n - 1; t++) {
      const d0 = H.dates[t];
      if (from && d0 < from) continue;
      if (to && H.dates[t + h] > to) continue;
      (origins[h] ||= []).push(d0);
      const realized = P.tenors.map((ten) => H.yields[ten][t + h]);
      let bNS = null, bSV = null;
      if (models.includes('dns_ar1')) bNS = [0, 1, 2].map((k) => arForecast(P.ns[k], t, h));
      if (models.includes('nss_ar1')) {
        const base = {}; for (const k of ['TAU1', 'TAU2']) base[k] = H.params[k][t];
        bSV = ['BETA0', 'BETA1', 'BETA2', 'BETA3'].map((k) => arForecast(H.params[k], t, h));
        bSV = { BETA0: bSV[0], BETA1: bSV[1], BETA2: bSV[2], BETA3: bSV[3], ...base };
      }
      P.tenors.forEach((ten, j) => {
        const f = {};
        f.rw = H.yields[ten][t];
        if (models.includes('dns_rw')) f.dns_rw = nsYield([P.ns[0][t], P.ns[1][t], P.ns[2][t]], P.tauM[j], lambda);
        if (bNS) f.dns_ar1 = nsYield(bNS, P.tauM[j], lambda);
        if (bSV) f.nss_ar1 = svensson(bSV, P.years[j]);
        for (const m of models) if (f[m] != null) push(m, h, j, (f[m] - realized[j]) * 100);
      });
    }
  }
  const rows = [];
  for (const m of models) for (const h of horizons) P.tenors.forEach((ten, j) => {
    const e = err[`${m}|${h}|${j}`]; if (!e || !e.length) return;
    rows.push({ model: m, h, tenor: ten, n: e.length, rmse: Math.sqrt(e.reduce((s, x) => s + x * x, 0) / e.length), mae: e.reduce((s, x) => s + Math.abs(x), 0) / e.length });
  });
  const get = (m, h, t) => rows.find((r) => r.model === m && r.h === h && r.tenor === t);
  const relative = rows.filter((r) => r.model !== 'rw').map((r) => ({ model: r.model, h: r.h, tenor: r.tenor, ratio: r.rmse / get('rw', r.h, r.tenor).rmse }));
  const avgRel = {};
  for (const m of models) if (m !== 'rw') for (const h of horizons) {
    const rr = relative.filter((r) => r.model === m && r.h === h).map((r) => r.ratio);
    if (rr.length) avgRel[`${m}|${h}`] = Math.exp(rr.reduce((s, x) => s + Math.log(x), 0) / rr.length); // geometrisches Mittel
  }
  const nByH = {}; for (const h of horizons) nByH[h] = (origins[h] || []).length;
  const all = Object.values(origins).flat().sort();
  return { rows, relative, avgRel, nByH, firstOrigin: all[0], lastOrigin: all.at(-1), tenors: P.tenors, horizons, models };
}

/** Gleiche Fit-Qualität: RMSE des NS-Querschnittsfits in bp je Laufzeit (zur Einordnung). */
export function fitErrors(H, lambda = LAMBDA_M) {
  const P = prepare(H, lambda);
  return P.tenors.map((ten, j) => {
    let s = 0; for (let i = 0; i < P.n; i++) { const e = (nsYield([P.ns[0][i], P.ns[1][i], P.ns[2][i]], P.tauM[j], lambda) - H.yields[ten][i]) * 100; s += e * e; }
    return { tenor: ten, rmse: Math.sqrt(s / P.n) };
  });
}
