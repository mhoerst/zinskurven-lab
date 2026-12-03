// Minimaler, sicherer Markdown-Renderer für den Praktikanten-Guide (Überschriften, Listen, Tabellen, Code, fett/kursiv, <details>).
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function inline(s) {
  const math = [];
  s = s.replace(/\$[^$\n]+\$/g, (m) => { math.push(m); return `\u0000${math.length - 1}\u0000`; });
  s = esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => esc(math[i]));
}
export function renderMarkdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = []; let i = 0;
  const flushPara = (buf) => { if (buf.length) out.push('<p>' + inline(buf.join(' ')) + '</p>'); };
  let para = [];
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*$/.test(l)) { flushPara(para); para = []; i++; continue; }
    if (/^(<details>|<\/details>|<summary>.*<\/summary>)\s*$/.test(l.trim())) { flushPara(para); para = []; out.push(l.trim().replace(/<summary>(.*)<\/summary>/, (_, t) => `<summary>${inline(t)}</summary>`)); i++; continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { flushPara(para); para = []; const n = h[1].length + 1; const id = h[2].toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, ''); out.push(`<h${n} id="g-${id}">${inline(h[2])}</h${n}>`); i++; continue; }
    if (/^```/.test(l)) { flushPara(para); para = []; const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      flushPara(para); para = [];
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(l); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<div class="table-wrap"><table class="tbl"><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    const li = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(l);
    if (li) {
      flushPara(para); para = [];
      const ordered = /\d/.test(li[2]); const items = [];
      while (i < lines.length && /^(\s*)([-*]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')); i++; }
      out.push(`<${ordered ? 'ol' : 'ul'}>` + items.map((t) => `<li>${inline(t)}</li>`).join('') + `</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    if (/^>\s?/.test(l)) { flushPara(para); para = []; const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); out.push('<blockquote>' + inline(q.join(' ')) + '</blockquote>'); continue; }
    para.push(l.trim()); i++;
  }
  flushPara(para);
  return out.join('\n');
}
