// Offline: App-Shell cache-first, Kurvendaten network-first mit Cache-Fallback. ECB-API wird nicht abgefangen.
const V = 'zkl-v2';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'src/app.js', 'src/core.js', 'src/data.js', 'src/charts.js', 'src/extra-ui.js', 'src/csrbb.js', 'src/irrbb.js', 'src/backtest.js', 'src/md.js', 'src/guide.md', 'data/history.json', 'src/style.css', 'vendor/katex/katex.min.js', 'vendor/katex/auto-render.min.js', 'vendor/katex/katex.min.css', 'data/curve.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('/data/curve.json')) {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  // App-Shell: Stale-while-revalidate (sofort aus dem Cache, im Hintergrund aktualisieren)
  e.respondWith(caches.open(V).then((c) => c.match(e.request).then((m) => { const f = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => m); return m || f; })));
});
