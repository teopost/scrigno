// Service worker di Scrigno: tiene in cache solo l'applicazione (pagina, script, stili, icone), così si apre
// subito e si può installare. Gli archivi (vault/) NON passano mai dalla cache: sempre dalla rete.
const VERSION = new URL(self.location).searchParams.get('v') || 'dev';
const CACHE = `scrigno-${VERSION}`;
const SHELL = ['./', './favicon.svg', './manifest.webmanifest', './icon-192.png'];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('scrigno-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  const path = url.pathname.slice(scope.pathname.length);
  if (path.startsWith('vault') || path === 'demo.kdbx' || path === 'sw.js') return; // sempre dalla rete

  if (req.mode === 'navigate') {
    // pagina: prima la rete (versione nuova), la cache solo se offline
    ev.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put('./', c)); return r; })
      .catch(() => caches.match('./')));
    return;
  }
  if (path.startsWith('assets/')) {
    // file con hash nel nome: non cambiano mai
    ev.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); }
      return r;
    })));
    return;
  }
  ev.respondWith(fetch(req).catch(() => caches.match(req)));
});
