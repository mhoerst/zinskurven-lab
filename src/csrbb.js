// CSRBB (Credit Spread Risk in the Banking Book): Spread-Schocks je Rating und Laufzeit-Bucket auf ein ILLUSTRATIVES Wertpapierportfolio.
// ALLE Zahlen (Volumina, Spreads, Schocks) sind Beispieldaten/Annahmen – keine aufsichtlich vorgegebenen Schocks:
// EBA/GL/2022/14 verlangt die Messung von CSRBB, schreibt aber keine Standardschocks vor.
import { svensson, sum } from './core.js';

export const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB'];
export const BUCKETS = [{ label: '2Y', years: 2 }, { label: '5Y', years: 5 }, { label: '10Y', years: 10 }];

/** Beispielportfolio Mio. EUR Nominal (synthetisch). */
export const EXAMPLE_NOTIONAL = {
  AAA: { '2Y': 60, '5Y': 40, '10Y': 20 },
  AA: { '2Y': 50, '5Y': 60, '10Y': 30 },
  A: { '2Y': 40, '5Y': 70, '10Y': 35 },
  BBB: { '2Y': 20, '5Y': 45, '10Y': 25 },
  BB: { '2Y': 0, '5Y': 10, '10Y': 5 },
};
/** Beispiel-Anfangsspreads in bp (illustrativ, grob in der Größenordnung von EUR-Unternehmens-/Covered-Spreads; NICHT als Marktdaten verwenden). */
export const EXAMPLE_SPREAD = {
  AAA: { '2Y': 15, '5Y': 25, '10Y': 35 },
  AA: { '2Y': 30, '5Y': 45, '10Y': 60 },
  A: { '2Y': 55, '5Y': 80, '10Y': 105 },
  BBB: { '2Y': 100, '5Y': 140, '10Y': 175 },
  BB: { '2Y': 250, '5Y': 320, '10Y': 380 },
};
/** Beispiel-Schockszenarien (bp, Aufweitung je Rating) – Annahmen, kein Aufsichtsstandard. */
export const SPREAD_SCENARIOS = [
  { id: 'mild', name: 'Moderate Ausweitung', mult: 1, shocks: { AAA: 20, AA: 30, A: 50, BBB: 90, BB: 200 } },
  { id: 'stress', name: 'Stress (2×)', mult: 2, shocks: { AAA: 40, AA: 60, A: 100, BBB: 180, BB: 400 } },
  { id: 'tight', name: 'Einengung', mult: -0.5, shocks: { AAA: -10, AA: -15, A: -25, BBB: -45, BB: -100 } },
];
/** Laufzeitfaktor auf den Rating-Schock (Spreadkurven flachen im Stress oft ab; hier einfache Annahme). */
export const BUCKET_FACTOR = { '2Y': 0.8, '5Y': 1.0, '10Y': 1.1 };

/** Preis (je 100 Nominal) einer jährlichen Kuponanleihe, Kupon = Spotrate(T)+Spread (≈ pari), Diskont stetig mit Spot(t)+Spread. */
export function bondPrice(params, T, couponPct, spreadBp) {
  let p = 0;
  for (let t = 1; t <= T + 1e-9; t++) {
    const cf = couponPct + (t >= T - 1e-9 ? 100 : 0);
    p += cf * Math.exp(-((svensson(params, t) + spreadBp / 100) / 100) * t);
  }
  return p;
}

/** Bewertung einer Position: Preis Basis, ΔPV bei Spreadänderung dS (bp, Spread ≥ 0), CS01 (+1 bp) in Mio. EUR. */
export function positionValue(params, notional, years, spread0, dS) {
  const coupon = svensson(params, years) + spread0 / 100; // Prozent
  const p0 = bondPrice(params, years, coupon, spread0);
  const s1 = Math.max(0, spread0 + dS);
  const p1 = bondPrice(params, years, coupon, s1);
  const pU = bondPrice(params, years, coupon, spread0 + 1);
  const f = notional / 100;
  return { pv0: p0 * f, dPv: (p1 - p0) * f, cs01: (pU - p0) * f, effShock: s1 - spread0 };
}

/**
 * Gesamtauswertung. portfolio = {notional, spread}; scenario = {shocks{rating: bp}}; tier1 optional (Mio.).
 * Rückgabe: Positionsliste, Summen je Rating/Bucket, Gesamt-CS01, Gesamt-ΔPV.
 */
export function evaluateCsrbb(params, portfolio, scenario, { tier1 = null, factors = BUCKET_FACTOR } = {}) {
  const rows = [];
  for (const r of RATINGS) for (const b of BUCKETS) {
    const N = portfolio.notional[r]?.[b.label] || 0;
    if (!N) continue;
    const dS = (scenario.shocks[r] || 0) * (factors[b.label] ?? 1);
    rows.push({ rating: r, bucket: b.label, notional: N, spread: portfolio.spread[r][b.label], dS, ...positionValue(params, N, b.years, portfolio.spread[r][b.label], dS) });
  }
  const agg = (key, vals) => vals.map((v) => { const x = rows.filter((q) => q[key] === v); return { key: v, notional: sum(x, (q) => q.notional), cs01: sum(x, (q) => q.cs01), dPv: sum(x, (q) => q.dPv), pv0: sum(x, (q) => q.pv0) }; });
  const byRating = agg('rating', RATINGS), byBucket = agg('bucket', BUCKETS.map((b) => b.label));
  const total = { notional: sum(rows, (q) => q.notional), cs01: sum(rows, (q) => q.cs01), dPv: sum(rows, (q) => q.dPv), pv0: sum(rows, (q) => q.pv0) };
  return { rows, byRating, byBucket, total, dPvT1: tier1 ? total.dPv / tier1 : null, linear: sum(rows, (q) => q.cs01 * q.dS) };
}
