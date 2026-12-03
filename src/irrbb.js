// ΔEVE und ΔNII (12 Monate, konstante Bilanz) unter den sechs aufsichtlichen Szenarien + Ausreißertest (SOT).
// Einheiten: Mio. EUR. Alle Positionen im Beispielbuch sind SYNTHETISCH (Beispieldaten, keine Bankdaten).
import { svensson, scenarioShocks, SCENARIOS, DEFAULT_TENORS, parseTenor, sum } from './core.js';

export const SOT_EVE = 0.15;   // Art. 98 (5) CRD: ΔEVE < −15 % des Kernkapitals (Tier 1) in einem der sechs Szenarien
export const SOT_NII = 0.05;   // NII-Test (parallel auf/ab): ΔNII < −5 % Tier 1 (Delegierte VO (EU) 2024/856; Schwelle bitte im Rechtstext prüfen, im UI änderbar)
export const NMD_CAP_YEARS = 5; // EBA/GL/2022/14: gewichtete Ø-Laufzeit für Retail-/NFC-Einlagen max. 5 Jahre

export const EXAMPLE_BOOK = {
  name: 'Beispielbuch „Muster-Sparkasse“ (synthetisch)',
  tier1: 150,
  positions: [
    { id: 'a1', name: 'Wohnungsbaudarlehen (fest, Annuität 10 J.)', side: 'A', type: 'annuity', amount: 700, rate: 2.8, term: 10 },
    { id: 'a2', name: 'Gewerbekredite (fest, endfällig 4 J.)', side: 'A', type: 'bullet', amount: 350, rate: 3.4, term: 4 },
    { id: 'a3', name: 'Kredite variabel (3M-Reset)', side: 'A', type: 'float', amount: 300, rate: 4.0, reset: 3 },
    { id: 'a4', name: 'Staatsanleihen (fest, 5 J.)', side: 'A', type: 'bullet', amount: 300, rate: 2.6, term: 5 },
    { id: 'a5', name: 'Zentralbankguthaben / Liquidität (1M)', side: 'A', type: 'float', amount: 200, rate: 2.0, reset: 1 },
    { id: 'l1', name: 'Sichteinlagen (NMD, Kern 60 %, Ø 5 J.)', side: 'L', type: 'nmd', amount: 550, rate: 0.3, core: 0.6, avg: 5, beta: 0.3 },
    { id: 'l2', name: 'Spareinlagen (NMD, Kern 70 %, Ø 4 J.)', side: 'L', type: 'nmd', amount: 450, rate: 1.0, core: 0.7, avg: 4, beta: 0.5 },
    { id: 'l3', name: 'Termineinlagen (fest, 3 J.)', side: 'L', type: 'bullet', amount: 300, rate: 2.6, term: 3 },
    { id: 'l4', name: 'Pfandbriefe (fest, 7 J.)', side: 'L', type: 'bullet', amount: 300, rate: 3.0, term: 7 },
    { id: 'l5', name: 'Interbankenrefinanzierung (3M-Reset)', side: 'L', type: 'float', amount: 70, rate: 2.2, reset: 3 },
  ],
};

/** Zahlungsstrom einer Position [{t, cf}] in Mio. EUR (Beträge positiv). Keine Zinsen auf NMD (nur Kapitalfluss, EBA-Standardansatz). */
export function cashflows(p) {
  const A = p.amount, r = (p.rate || 0) / 100;
  const out = [];
  switch (p.type) {
    case 'bullet': {
      const T = p.term;
      for (let k = 1; k < T - 1e-9; k++) out.push({ t: k, cf: A * r });
      out.push({ t: T, cf: A * (1 + r * (T - Math.floor(T - 1e-9))) });
      break;
    }
    case 'annuity': {
      const n = Math.round(p.term);
      const pay = r === 0 ? A / n : (A * r) / (1 - Math.pow(1 + r, -n));
      for (let k = 1; k <= n; k++) out.push({ t: k, cf: pay });
      break;
    }
    case 'float': {
      const t = (p.reset || 3) / 12;
      out.push({ t, cf: A * (1 + r * t) });
      break;
    }
    case 'nmd': {
      const avg = Math.min(p.avg || 1, NMD_CAP_YEARS);
      const core = A * (p.core ?? 0.5), non = A - core;
      out.push({ t: 1 / 12, cf: non });
      const N = Math.max(1, Math.round(2 * avg - 1)); // gleichmäßige Jahrestranchen 1..N → Ø-Laufzeit = (N+1)/2 = avg
      for (let k = 1; k <= N; k++) out.push({ t: k, cf: core / N });
      break;
    }
    default: throw new Error('Unbekannter Typ ' + p.type);
  }
  return out;
}

/** Ø-Laufzeit (Jahre) des Zahlungsstroms (gewichtet nach Kapitalanteil, grob: nach Barwert-freien Cashflows ohne Zinsen). */
export function nmdAverageMaturity(p) {
  const cf = cashflows(p); const tot = sum(cf, (x) => x.cf);
  return sum(cf, (x) => x.t * x.cf) / tot;
}

/** Kurve in Prozent bei t aus Svensson-Parametern, plus Schock (bp) → Diskontfaktor (stetig). */
export function discountFactor(params, t, shockBp = 0) {
  const r = svensson(params, t);
  return Math.exp(-((r + shockBp / 100) / 100) * t);
}

/** Schock (bp) bei Laufzeit t für Szenario, inkl. Floor. scenarioId null → 0. */
export function shockAt(params, id, t, floor = true) {
  if (!id) return 0;
  return scenarioShocks(id, [t], [svensson(params, t)], floor)[0];
}

/** Barwert einer Position (Mio. EUR) unter Szenario id (null = Basis). */
export function pv(p, params, id = null, floor = true, shiftFn = null) {
  return sum(cashflows(p), (c) => c.cf * discountFactor(params, c.t, (shiftFn ? shiftFn(c.t) : shockAt(params, id, c.t, floor))));
}

/** EVE = Σ Barwert(Aktiva) − Σ Barwert(Passiva); Eigenkapital ausgeschlossen. */
export function eve(book, params, id = null, floor = true, shiftFn = null) {
  let a = 0, l = 0;
  for (const p of book.positions) { const v = pv(p, params, id, floor, shiftFn); if (p.side === 'A') a += v; else l += v; }
  return { assets: a, liabilities: l, eve: a - l };
}

/** Zinsänderung (Prozentpunkte) für die 12M-Wiederanlage einer Position: Schock bei passender Laufzeit. */
function repricingEffects(p, params, id, floor) {
  // Rückgabe: Δ Zinsertrag/-aufwand in Mio. EUR (positiv = höherer Betrag der Position)
  const sh = (t) => shockAt(params, id, t, floor) / 10000; // Dezimal
  const A = p.amount;
  switch (p.type) {
    case 'float': { const k = (p.reset || 3) / 12; return A * sh(k) * Math.max(0, 1 - k); }
    case 'bullet': { if (p.term > 1) return 0; return A * sh(p.term) * (1 - p.term); }
    case 'annuity': {
      const n = Math.round(p.term), r = p.rate / 100;
      const pay = r === 0 ? A / n : (A * r) / (1 - Math.pow(1 + r, -n));
      const repaid = pay - A * r; // Tilgung im 1. Jahr, wird (konstante Bilanz) im Mittel nach 6 Monaten zum neuen Marktzins ersetzt
      return repaid * sh(p.term) * 0.5;
    }
    case 'nmd': {
      const s = sh(0.25) * 100; // Prozentpunkte; Weitergabe mit β, Einlagenzins nicht unter 0
      const newRate = Math.max(0, p.rate + (p.beta ?? 0.5) * s);
      return A * (newRate - p.rate) / 100;
    }
    default: return 0;
  }
}

/** Basis-NII (12M, Mio. EUR): Zinsertrag der Aktiva − Zinsaufwand der Passiva zum aktuellen Satz. */
export function baseNII(book) {
  return sum(book.positions, (p) => (p.side === 'A' ? 1 : -1) * p.amount * (p.rate / 100));
}
/** ΔNII (12M, konstante Bilanz) unter Szenario. */
export function deltaNII(book, params, id, floor = true) {
  return sum(book.positions, (p) => (p.side === 'A' ? 1 : -1) * repricingEffects(p, params, id, floor));
}

/** Alle sechs Szenarien + SOT. */
export function evaluateBook(book, params, { floor = true, tier1 = book.tier1, sotEve = SOT_EVE, sotNii = SOT_NII } = {}) {
  const base = eve(book, params, null, floor);
  const scen = SCENARIOS.map((s) => {
    const e = eve(book, params, s.id, floor);
    return { id: s.id, name: s.name, short: s.short, eve: e.eve, dEve: e.eve - base.eve, dEveT1: (e.eve - base.eve) / tier1, dNii: deltaNII(book, params, s.id, floor), parallel: s.id.startsWith('parallel') };
  });
  const worstEve = scen.reduce((w, s) => (s.dEve < w.dEve ? s : w), scen[0]);
  const parallel = scen.filter((s) => s.parallel);
  const worstNii = parallel.reduce((w, s) => (s.dNii < w.dNii ? s : w), parallel[0]);
  const nii0 = baseNII(book);
  return {
    base, nii0, tier1, scenarios: scen, worstEve, worstNii,
    eveRatio: worstEve.dEve / tier1, niiRatio: worstNii.dNii / tier1,
    eveOutlier: worstEve.dEve / tier1 < -sotEve, niiOutlier: worstNii.dNii / tier1 < -sotNii, sotEve, sotNii,
  };
}

// ---------- Key-Rate-Sensitivitäten des EVE (Brücke zum PV01-Reiter) ----------

/** Dreiecksgewichte (Partition der Eins, flache Extrapolation) für Knoten ks (aufsteigend, Jahre) bei Laufzeit t. */
export function hatWeights(ks, t) {
  const w = new Array(ks.length).fill(0);
  if (t <= ks[0]) { w[0] = 1; return w; }
  if (t >= ks.at(-1)) { w[ks.length - 1] = 1; return w; }
  for (let i = 0; i < ks.length - 1; i++) if (t >= ks[i] && t <= ks[i + 1]) { const x = (t - ks[i]) / (ks[i + 1] - ks[i]); w[i] = 1 - x; w[i + 1] = x; break; }
  return w;
}
/** KR01 des EVE je Schlüssellaufzeit: ΔEVE bei +1 bp Dreiecksschock (Mio. EUR/bp). Σ = Parallel-PV01. */
export function eveKeyRates(book, params, labels = DEFAULT_TENORS) {
  const ks = labels.map(parseTenor);
  const base = eve(book, params, null, false, () => 0).eve;
  return labels.map((label, i) => ({ label, years: ks[i], kr01: eve(book, params, null, false, (t) => hatWeights(ks, t)[i]).eve - base }));
}
export function evePv01(book, params) {
  return eve(book, params, null, false, () => 1).eve - eve(book, params, null, false, () => 0).eve;
}
