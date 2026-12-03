// Schlanke SVG-Diagramme ohne Abhängigkeiten. Farben über CSS-Variablen (Dark Mode).
const W = 640, H = 330, M = { l: 88, r: 18, t: 18, b: 46 };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function niceTicks(min, max, n = 5) {
  if (!(max > min)) { max = min + 1; }
  const span = max - min;
  const raw = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const t = [];
  for (let v = lo; v <= hi + step / 2; v += step) t.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { ticks: t, lo, hi };
}

function frame(inner, { title, desc }) {
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet"><title>${esc(title)}</title><desc>${esc(desc || title)}</desc>${inner}</svg>`;
}

function yAxis(lo, hi, ticks, fmt, label) {
  const sy = (v) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
  let s = '';
  for (const t of ticks) {
    const y = sy(t);
    s += `<line class="grid${t === 0 ? ' zero' : ''}" x1="${M.l}" x2="${W - M.r}" y1="${y}" y2="${y}"/><text class="ax" x="${M.l - 8}" y="${y + 4}" text-anchor="end">${esc(fmt(t))}</text>`;
  }
  if (label) s += `<text class="ax ttl" transform="rotate(-90)" x="${-(M.t + (H - M.t - M.b) / 2)}" y="14" text-anchor="middle">${esc(label)}</text>`;
  return { svg: s, sy };
}

/** Kurvendiagramm; x-Achse Wurzel-Skala (Kurzfristbereich bleibt lesbar). */
export function lineChart({ series, xTicks, yLabel, yFmt, title, points = [], xRange = null }) {
  const xs = series.flatMap((s) => s.points.map((p) => p[0]));
  const ys = series.flatMap((s) => s.points.map((p) => p[1])).concat(points.map((p) => p.y));
  const xmax = Math.max(...xs), xmin = 0;
  const { ticks, lo, hi } = niceTicks(Math.min(...ys) - 0.05, Math.max(...ys) + 0.05, 5);
  const ya = yAxis(lo, hi, ticks, yFmt, yLabel);
  const sx = xRange
    ? (x) => M.l + ((x - xRange[0]) / (xRange[1] - xRange[0])) * (W - M.l - M.r)
    : (x) => M.l + (Math.sqrt(x) / Math.sqrt(xmax)) * (W - M.l - M.r);
  let s = ya.svg;
  let last = -1e9;
  for (const t of xTicks) {
    const x = sx(t.v);
    s += `<line class="tick" x1="${x}" x2="${x}" y1="${H - M.b}" y2="${H - M.b + 5}"/>`;
    if (x - last >= 34) { s += `<text class="ax" x="${x}" y="${H - M.b + 20}" text-anchor="middle">${esc(t.label)}</text>`; last = x; }
  }
  s += `<line class="axis" x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}"/>`;
  series.forEach((se, i) => {
    const d = se.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${ya.sy(p[1]).toFixed(1)}`).join('');
    s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2.4" ${se.dash ? 'stroke-dasharray="6 5"' : ''} stroke-linejoin="round"/>`;
    if (se.markers) for (const m of se.markers) s += `<circle cx="${sx(m[0])}" cy="${ya.sy(m[1])}" r="4.2" fill="${se.color}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(m[2])}</title></circle>`;
  });
  for (const p of points) s += `<g><circle cx="${sx(p.x)}" cy="${ya.sy(p.y)}" r="5" fill="var(--c4)" stroke="var(--surface)" stroke-width="1.5"><title>${esc(p.label)}</title></circle><text class="ax" x="${sx(p.x) + 9}" y="${ya.sy(p.y) - 8}">${esc(p.text)}</text></g>`;
  // Legende
  let lx = M.l + 8;
  series.forEach((se) => {
    s += `<g><line x1="${lx}" x2="${lx + 22}" y1="${M.t + 8}" y2="${M.t + 8}" stroke="${se.color}" stroke-width="2.4" ${se.dash ? 'stroke-dasharray="6 5"' : ''}/><text class="ax" x="${lx + 28}" y="${M.t + 12}">${esc(se.name)}</text></g>`;
    lx += 40 + se.name.length * 6.6;
  });
  return frame(s, { title, desc: title });
}

export function barChart({ labels, values, yLabel, fmt, title, colorFn }) {
  const { ticks, lo, hi } = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 5);
  const ya = yAxis(lo, hi, ticks, fmt, yLabel);
  const n = labels.length, bw = (W - M.l - M.r) / n;
  let s = ya.svg;
  values.forEach((v, i) => {
    const x = M.l + i * bw + bw * 0.18, w = bw * 0.64;
    const y0 = ya.sy(0), y1 = ya.sy(v);
    s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1, Math.abs(y1 - y0))}" rx="3" fill="${colorFn ? colorFn(v, i) : v >= 0 ? 'var(--pos)' : 'var(--neg)'}"><title>${esc(labels[i])}: ${esc(fmt(v))}</title></rect>`;
    s += `<text class="ax" x="${M.l + i * bw + bw / 2}" y="${H - M.b + 20}" text-anchor="middle">${esc(labels[i])}</text>`;
    if (bw > 42) s += `<text class="ax val" x="${M.l + i * bw + bw / 2}" y="${(v >= 0 ? y1 - 5 : y1 + 13)}" text-anchor="middle">${esc(fmt(v))}</text>`;
  });
  s += `<line class="axis" x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}"/>`;
  return frame(s, { title });
}

export function waterfallChart({ steps, total, yLabel, fmt, title }) {
  const all = steps.flatMap((s) => [s.from, s.to]).concat([0, total]);
  const { ticks, lo, hi } = niceTicks(Math.min(...all), Math.max(...all), 5);
  const ya = yAxis(lo, hi, ticks, fmt, yLabel);
  const n = steps.length + 1, bw = (W - M.l - M.r) / n;
  let s = ya.svg;
  steps.forEach((st, i) => {
    const x = M.l + i * bw + bw * 0.16, w = bw * 0.68;
    const y0 = ya.sy(st.from), y1 = ya.sy(st.to);
    s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1.5, Math.abs(y1 - y0))}" rx="2" fill="${st.value >= 0 ? 'var(--pos)' : 'var(--neg)'}"><title>${esc(st.label)}: ${esc(fmt(st.value))} (kumuliert ${esc(fmt(st.to))})</title></rect>`;
    s += `<line class="conn" x1="${x + w}" x2="${x + bw}" y1="${y1}" y2="${y1}"/>`;
    s += `<text class="ax" x="${M.l + i * bw + bw / 2}" y="${H - M.b + 20}" text-anchor="middle">${esc(st.label)}</text>`;
  });
  const i = steps.length, x = M.l + i * bw + bw * 0.16, w = bw * 0.68;
  const y0 = ya.sy(0), y1 = ya.sy(total);
  s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1.5, Math.abs(y1 - y0))}" rx="2" fill="var(--c1)"><title>Summe: ${esc(fmt(total))}</title></rect>`;
  s += `<text class="ax val" x="${x + w / 2}" y="${total >= 0 ? y1 - 6 : y1 + 14}" text-anchor="middle">${esc(fmt(total))}</text>`;
  s += `<text class="ax" x="${M.l + i * bw + bw / 2}" y="${H - M.b + 20}" text-anchor="middle" font-weight="700">Σ</text>`;
  s += `<line class="axis" x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}"/>`;
  return frame(s, { title });
}
