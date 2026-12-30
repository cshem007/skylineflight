// Keeps what you have used, so the simulator also opens without internet. Online you always get the newest version.
const BOX = 'skyline-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const named = u => /\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(u.pathname);          // built files: a new version gets a new name
const font = u => u.host === 'fonts.gstatic.com' || u.host === 'fonts.googleapis.com';
const bare = u => u.origin + u.pathname + (font(u) ? u.search : '');
async function keep(u, r) {
  if (!r.ok || r.status === 206) return; const box = await caches.open(BOX); await box.put(bare(u), r);
  if (named(u)) { const stem = u.href.replace(/-[\w-]{8}\.(\w+)$/, ''), ext = u.pathname.split('.').pop(); for (const k of await box.keys()) if (k.url !== bare(u) && k.url.endsWith('.' + ext) && k.url.replace(/-[\w-]{8}\.(\w+)$/, '') === stem) await box.delete(k); }
}
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || q.headers.has('range') || (u.origin !== location.origin && !font(u)) || u.pathname.endsWith('.apk')) return;
  e.respondWith((async () => {
    const old = () => caches.open(BOX).then(async b => await b.match(bare(u)) || b.match(bare(u).replace(/(index)?\.html$/, '')));      // Cloudflare serves plane.html as /plane
    if (named(u) || font(u)) { const o = await old(); if (o) return o; }
    try { const r = await fetch(q); const c = r.clone(); e.waitUntil(keep(u, c).catch(() => {})); return r; }
    catch (err) { const o = await old(); if (o) return o; throw err; }
  })());
});
// the first visit loads before this file is in charge: the page then tells us what it used
self.addEventListener('message', e => { if (Array.isArray(e.data)) e.waitUntil(Promise.all(e.data.map(async h => { const u = new URL(h); if ((u.origin === location.origin || font(u)) && !u.pathname.endsWith('.apk')) { const b = await caches.open(BOX); if (!await b.match(bare(u))) await keep(u, await fetch(h)); } })).catch(() => {})); });
