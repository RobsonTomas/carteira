// Mantém o app funcionando offline. Ao publicar uma nova versão, aumente VERSION.
const VERSION = 'carteira-v7.1';
const SHELL = ['./', 'index.html', 'js/core.js', 'js/data.js', 'js/ui.js', 'js/views.js', 'js/forms.js', 'js/main.js', 'styles.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/onest-latin.woff2', 'fonts/onest-latin-ext.woff2'];
const CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//;

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== 'carteira-cdn').map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (CDN.test(req.url)) {
    // bibliotecas de leitura (PDF/OCR): baixa uma vez e reutiliza offline
    e.respondWith(caches.open('carteira-cdn').then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; })));
  } else if (url.origin === location.origin) {
    // app: usa a rede quando há conexão (pega atualizações) e o cache quando offline
    e.respondWith(fetch(req).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(req, r.clone())); return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
