const CACHE_NAME = 'qr-studio-v8';

const LOCAL_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

// باید دقیقاً با آدرس‌های داخل index.html یکی باشد
const EXTERNAL_ASSETS = [
  'https://cdn.jsdelivr.net/npm/qr-code-styling@1.5.0/lib/qr-code-styling.js',
  'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;800&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(LOCAL_ASSETS);
    // اگر اینترنت قطع بود، نصب لغو نشود
    await Promise.allSettled(EXTERNAL_ASSETS.map(async (url) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(url, { mode: 'cors', credentials: 'omit', signal: controller.signal });
        if (response && response.ok) await cache.put(url, response);
      } catch (err) { console.warn('Failed to cache external asset:', url); }
      finally { clearTimeout(timeout); }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => key !== CACHE_NAME ? caches.delete(key) : null));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;

  const url = new URL(req.url);
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');

  // HTML: فوری از کش نشان بده و در پس‌زمینه تازه کن (دیگر منتظر شبکه نمی‌مانیم)
  if (isHtml) {
    const network = fetch(req).then(async (res) => {
      if (res && res.status === 200) (await caches.open(CACHE_NAME)).put(req, res.clone());
      return res;
    }).catch(() => null);
    event.waitUntil(network);
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html'));
      return cached || (await network) || Response.error();
    })());
    return;
  }

  // فونت و اسکریپت‌ها: Cache-First
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && (res.status === 200 || res.type === 'opaque')) (await caches.open(CACHE_NAME)).put(req, res.clone());
      return res;
    } catch (err) {
      return new Response('', { status: 408, statusText: 'Offline' });
    }
  })());
});
