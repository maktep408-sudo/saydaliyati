/**
 * Service Worker: يجعل التطبيق يعمل دون إنترنت.
 *
 * مهم: عند نشر أي تعديل، ارفع رقم VERSION هنا (و APP_VERSION في js/config.js).
 * بدون ذلك يبقى المستخدمون على النسخة القديمة. بيانات المستخدم في IndexedDB
 * لا علاقة لها بهذا الملف ولا تتأثر بالتحديث.
 */
const VERSION = '1.0.0';

// GitHub Pages serves all your projects from one origin, so only touch our own caches.
const PREFIX = 'saydaliyati-';
const APP_CACHE = `${PREFIX}app-${VERSION}`;
const FONT_CACHE = `${PREFIX}fonts-1`;
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap';

/** Every file the app needs. Add new files here. */
const FILES = [
  './', 'manifest.json', 'css/styles.css',
  'js/app.js', 'js/backup.js', 'js/config.js', 'js/db.js', 'js/forms.js', 'js/images.js', 'js/lightbox.js', 'js/pwa.js', 'js/ui.js',
  'js/views/drug.js', 'js/views/folder.js', 'js/views/home.js', 'js/views/settings.js', 'js/views/topbar.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

/** Best effort: the app falls back to a system font if this fails. */
async function cacheFonts() {
  const cache = await caches.open(FONT_CACHE);
  if (await cache.match(FONT_CSS)) return;
  const response = await fetch(FONT_CSS);
  if (!response.ok) return;
  const css = await response.clone().text();
  const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
  await cache.addAll(urls);
  await cache.put(FONT_CSS, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all([
    caches.open(APP_CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
    cacheFonts().catch(() => {}),
  ]));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== APP_CACHE && key !== FONT_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Sent when the user taps "تحديث".
self.addEventListener('message', (event) => { if (event.data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.href.startsWith(self.registration.scope)) {
    event.respondWith(fromCache(APP_CACHE, './', request));
  } else if (url.origin === location.origin) {
    event.respondWith(fromCache(APP_CACHE, request, request));
  } else if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    event.respondWith(fromCache(FONT_CACHE, request.url, request));
  }
});

async function fromCache(name, key, request) {
  const cache = await caches.open(name);
  return (await cache.match(key, { ignoreSearch: name === APP_CACHE, ignoreVary: true })) ?? fetch(request);
}
