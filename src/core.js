// Zinskurven-Lab – reiner Rechenkern (keine DOM-Abhängigkeiten, auch in Node testbar)
// Vorzeichenkonvention: KR01_i = Änderung des Barwerts (PV) in EUR bei +1 bp im Bucket i.
// Positive Zinsänderung Δr in bp; ΔPV_i = KR01_i·Δr_i + ½·Γ_i·Δr_i²  (Γ in EUR/bp²).

export const PARAM_KEYS = ['BETA0', 'BETA1', 'BETA2', 'BETA3', 'TAU1', 'TAU2'];

export const DEFAULT_TENORS = ['3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '15Y', '20Y', '30Y'];

// ---------- Laufzeiten & Zahlen ----------

/** "3M" -> 0.25, "18M" -> 1.5, "2Y"/"2J" -> 2, "1W" -> 7/365.25*..., bare number = Jahre. null wenn ungültig. */
export function parseTenor(label) {
  if (label == null) return null;
  const s = String(label).trim().replace(',', '.').toUpperCase();
  const m = /^(\d+(?:\.\d+)?)\s*([DTWMYJA]?)$/.exec(s);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2] || 'Y';
  let years;
  if (u === 'D' || u === 'T') years = n / 365;
  else if (u === 'W') years = (n * 7) / 365;
  else if (u === 'M') years = n / 12;
  else years = n; // Y, J, A
  return years > 0 ? years : null;
}

/** Deutsche und englische Zahlenformate; Unicode-Minus; Tausenderpunkte. NaN bei Fehler. */
export function parseNumber(input) {
  if (typeof input === 'number') return input;
  if (input == null) return NaN;
  let s = String(input).trim().replace(/[\u2212\u2013\u2012]/g, '-').replace(/[\s\u00a0\u202f'€]/g, '');
  if (s === '') return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  const hasC = s.includes(',');
  const hasD = s.includes('.');
  if (hasC && hasD) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasC) {
    if (/^[+-]?\d{1,3}(,\d{3})+$/.test(s) && (s.match(/,/g) || []).length > 1) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (hasD) {
    if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.200 -> 1200 (deutsch)
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  const v = parseFloat(s);
  return neg ? -v : v;
}

/** Text aus Excel/CSV -> {rows:[{label,kr01,gamma}], skipped:[..]} */
export function parseBucketText(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];
  const skipped = [];
  for (const line of lines) {
    let cells;
    if (line.includes('\t')) cells = line.split('\t');
    else if (line.includes(';')) cells = line.split(';');
    else if (/^[^,\s]+\s*,/.test(line) && parseTenor(line.split(',')[0]) != null) cells = line.split(',');
    else cells = line.split(/\s+/);
    cells = cells.map((c) => c.trim());
    const label = cells[0];
    if (parseTenor(label) == null) { skipped.push(line); continue; }
    const kr01 = parseNumber(cells[1]);
    if (!Number.isFinite(kr01)) { skipped.push(line); continue; }
    const g = cells.length > 2 && cells[2] !== '' ? parseNumber(cells[2]) : 0;
    rows.push({ label: label.toUpperCase(), kr01, gamma: Number.isFinite(g) ? g : 0 });
  }
  return { rows, skipped };
}

export function toCsv(rows, sep = ';', decimal = ',') {
  const f = (x) => String(x).replace('.', decimal);
  return ['Laufzeit' + sep + 'KR01_EUR_je_bp' + sep + 'Gamma_EUR_je_bp2']
    .concat(rows.map((r) => [r.label, f(r.kr01), f(r.gamma || 0)].join(sep))).join('\n') + '\n';
}

// ---------- Svensson-Kurve (EZB-Parameter, stetige Verzinsung, Prozent) ----------

/** Spotrate in Prozent für Laufzeit m (Jahre) bei Parametern p. */
export function svensson(p, m) {
  if (!(m > 0)) m = 1e-6;
  const a = m / p.TAU1;
  const b = m / p.TAU2;
  const ea = Math.exp(-a);
  const eb = Math.exp(-b);
  const f1 = (1 - ea) / a;
  const f2 = f1 - ea;
  const f3 = (1 - eb) / b - eb;
  return p.BETA0 + p.BETA1 * f1 + p.BETA2 * f2 + p.BETA3 * f3;
}

/** Parameter eines Datums aus dem Datensatz {dates, params:{BETA0:[],...}} oder null. */
export function paramsAt(data, date) {
  const i = data.dates.indexOf(date);
  if (i < 0) return null;
  const p = {};
  for (const k of PARAM_KEYS) {
    const v = data.params[k][i];
    if (v == null || !Number.isFinite(v)) return null;
    p[k] = v;
  }
  return p;
}

/** Letztes vorhandenes Datum <= Zieldatum (ISO) oder null. dates aufsteigend. */
export function dateOnOrBefore(dates, target) {
  let res = null;
  for (const d of dates) { if (d <= target) res = d; else break; }
  return res;
}

function isoAddDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function isoAddMonths(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, dim));
  return d.toISOString().slice(0, 10);
}

/** Vergleichsdatum: '1D' (vorheriger Handelstag), '1W', '1M', '3M', 'YTD' (letzter Handelstag Vorjahr), oder ISO-Datum. */
export function comparisonDate(dates, latest, mode) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(mode)) return dateOnOrBefore(dates, mode);
  const idx = dates.indexOf(latest);
  switch (mode) {
    case '1D': return idx > 0 ? dates[idx - 1] : null;
    case '1W': return dateOnOrBefore(dates, isoAddDays(latest, -7));
    case '1M': return dateOnOrBefore(dates, isoAddMonths(latest, -1));
    case '3M': return dateOnOrBefore(dates, isoAddMonths(latest, -3));
    case 'YTD': return dateOnOrBefore(dates, `${Number(latest.slice(0, 4)) - 1}-12-31`);
    default: return null;
  }
}

/** Raten (Prozent) je Bucket-Laufzeit. */
export function ratesAt(p, years) { return years.map((m) => svensson(p, m)); }

/** Δr in bp je Bucket: (r_neu − r_alt)·100 */
export function deltaBp(rNow, rThen) { return rNow.map((r, i) => (r - rThen[i]) * 100); }

// ---------- P&L / ΔPV ----------

/** ΔPV je Bucket. Linear: KR01·Δ; mit Gamma: + ½·Γ·Δ². */
export function pnlBuckets(rows, dBp, useGamma = true) {
  return rows.map((r, i) => {
    const lin = r.kr01 * dBp[i];
    const conv = useGamma ? 0.5 * (r.gamma || 0) * dBp[i] * dBp[i] : 0;
    return { label: r.label, delta: dBp[i], linear: lin, convexity: conv, total: lin + conv };
  });
}
export const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);

// ---------- IRRBB-Schocks (EBA/GL/2018/02 Anhang III; Delegierte VO (EU) 2024/856 Art. 1, 2, Anh. I) ----------

export const EUR_SHOCK = { parallel: 200, short: 250, long: 100 }; // bp

export const SCENARIOS = [
  { id: 'parallel_up', name: 'Paralleler Aufwärtsschock', short: 'Parallel auf' },
  { id: 'parallel_down', name: 'Paralleler Abwärtsschock', short: 'Parallel ab' },
  { id: 'steepener', name: 'Steepener (kurz ↓, lang ↑)', short: 'Steepener' },
  { id: 'flattener', name: 'Flattener (kurz ↑, lang ↓)', short: 'Flattener' },
  { id: 'short_up', name: 'Kurzfristzins-Aufwärtsschock', short: 'Kurz auf' },
  { id: 'short_down', name: 'Kurzfristzins-Abwärtsschock', short: 'Kurz ab' },
];

/** Schock in bp für Laufzeit t (Jahre), vor Floor. */
export function irrbbShock(id, t, S = EUR_SHOCK) {
  const sh = S.short * Math.exp(-t / 4);
  const lo = S.long * (1 - Math.exp(-t / 4));
  switch (id) {
    case 'parallel_up': return S.parallel;
    case 'parallel_down': return -S.parallel;
    case 'short_up': return sh;
    case 'short_down': return -sh;
    case 'steepener': return -0.65 * Math.abs(sh) + 0.9 * Math.abs(lo);
    case 'flattener': return 0.8 * Math.abs(sh) - 0.6 * Math.abs(lo);
    default: throw new Error('Unbekanntes Szenario ' + id);
  }
}

/** Untergrenze nach Schock in Prozent: −1,5 % bei t=0, +3 bp/Jahr, 0 % ab 50 Jahren. */
export function postShockFloor(t) { return Math.min(0, -1.5 + 0.03 * t); }

/**
 * Effektive Schocks (bp) je Bucket nach optionalem Floor.
 * Floor gilt für den Zins nach Schock; liegt der beobachtete Zins schon darunter, gilt der niedrigere (Art. 2 Abs. 7).
 */
export function effectiveShocks(raw, years, ratesNowPct, applyFloor = true) {
  return raw.map((d, i) => {
    if (!applyFloor) return d;
    const floor = Math.min(postShockFloor(years[i]), ratesNowPct[i]);
    const post = Math.max(ratesNowPct[i] + d / 100, floor);
    return (post - ratesNowPct[i]) * 100;
  });
}

export function scenarioShocks(id, years, ratesNowPct, applyFloor = true, S = EUR_SHOCK) {
  return effectiveShocks(years.map((t) => irrbbShock(id, t, S)), years, ratesNowPct, applyFloor);
}

/** Alle Szenarien auswerten. custom = {name, shocks:[bp]} optional. Rückgabe inkl. worst (kleinstes total). */
export function evaluateScenarios(rows, years, ratesNowPct, { applyFloor = true, useGamma = true, custom = null, extra = [] } = {}) {
  const list = SCENARIOS.map((s) => ({ ...s, shocks: scenarioShocks(s.id, years, ratesNowPct, applyFloor), kind: 'eba' }));
  if (custom) list.push({ id: 'custom', name: custom.name || 'Benutzerdefiniert', short: 'Benutzer', shocks: custom.shocks.slice(), kind: 'custom' });
  for (const e of extra) list.push({ ...e, kind: 'extra' });
  const out = list.map((s) => {
    const b = pnlBuckets(rows, s.shocks, useGamma);
    return { ...s, buckets: b, linear: sum(b, (x) => x.linear), convexity: sum(b, (x) => x.convexity), total: sum(b, (x) => x.total) };
  });
  let worst = out[0];
  for (const o of out) if (o.total < worst.total) worst = o;
  return { scenarios: out, worst };
}

/** Wasserfall-Segmente: Start 0, je Bucket ein Balken, Ende Summe. */
export function waterfall(buckets) {
  let run = 0;
  const steps = buckets.map((b) => { const from = run; run += b.total; return { label: b.label, from, to: run, value: b.total }; });
  return { steps, total: run };
}

// ---------- Daten (EZB SDMX-CSV) ----------

export function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** EZB-CSV (format=csvdata) -> [{key, date, value}] */
export function parseEcbCsv(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const head = splitCsvLine(lines[0]);
  const ik = head.indexOf('KEY'), it = head.indexOf('TIME_PERIOD'), iv = head.indexOf('OBS_VALUE');
  if (ik < 0 || it < 0 || iv < 0) throw new Error('Unerwartetes CSV-Format der EZB');
  const res = [];
  for (const l of lines.slice(1)) {
    const c = splitCsvLine(l);
    const v = parseFloat(c[iv]);
    if (Number.isFinite(v)) res.push({ key: c[ik], date: c[it], value: v });
  }
  return res;
}

/** Zeilen der Parameter-Serien -> {dates, params}. Nur Tage mit allen 6 Parametern. */
export function buildCurveData(obs) {
  const byDate = new Map();
  for (const o of obs) {
    const k = o.key.split('.').pop();
    if (!PARAM_KEYS.includes(k)) continue;
    if (!byDate.has(o.date)) byDate.set(o.date, {});
    byDate.get(o.date)[k] = o.value;
  }
  const dates = [...byDate.keys()].filter((d) => PARAM_KEYS.every((k) => k in byDate.get(d))).sort();
  const params = {};
  for (const k of PARAM_KEYS) params[k] = dates.map((d) => byDate.get(d)[k]);
  return { dates, params };
}

export function buildEstr(obs) {
  const o = obs.filter((x) => x.key.startsWith('EST.')).sort((a, b) => (a.date < b.date ? -1 : 1));
  return { dates: o.map((x) => x.date), values: o.map((x) => x.value) };
}

export const ECB = {
  base: 'https://data-api.ecb.europa.eu/service/data',
  ycKey: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.' + PARAM_KEYS.join('+'),
  estrKey: 'EST/B.EU000A2X2A25.WT',
  portal: 'https://data.ecb.europa.eu/data/datasets/YC',
};
export function ecbUrls(startPeriod) {
  return {
    yc: `${ECB.base}/${ECB.ycKey}?startPeriod=${startPeriod}&format=csvdata`,
    estr: `${ECB.base}/${ECB.estrKey}?startPeriod=${startPeriod}&format=csvdata`,
  };
}

export function validateCurveData(d) {
  if (!d || !Array.isArray(d.dates) || !d.params) return false;
  if (d.dates.length < 2) return false;
  return PARAM_KEYS.every((k) => Array.isArray(d.params[k]) && d.params[k].length === d.dates.length);
}

// ---------- Portfolio-Datei ----------

export function portfolioToJson(p) {
  return JSON.stringify({ format: 'zinskurven-lab/portfolio', version: 1, name: p.name, currency: 'EUR',
    convention: 'KR01 = ΔPV in EUR je +1 bp; Gamma in EUR/bp²',
    buckets: p.rows.map((r) => ({ label: r.label, kr01: r.kr01, gamma: r.gamma || 0 })),
    customShocks: p.customShocks || null }, null, 2);
}
export function portfolioFromJson(text) {
  const o = JSON.parse(text);
  if (!o || o.format !== 'zinskurven-lab/portfolio' || !Array.isArray(o.buckets)) throw new Error('Keine gültige Zinskurven-Lab-Datei');
  const rows = o.buckets.map((b) => {
    if (parseTenor(b.label) == null) throw new Error('Ungültige Laufzeit: ' + b.label);
    const kr01 = parseNumber(b.kr01);
    if (!Number.isFinite(kr01)) throw new Error('Ungültiger KR01 bei ' + b.label);
    return { label: String(b.label).toUpperCase(), kr01, gamma: parseNumber(b.gamma ?? 0) || 0 };
  });
  return { name: o.name || 'Import', rows, customShocks: o.customShocks || null };
}
