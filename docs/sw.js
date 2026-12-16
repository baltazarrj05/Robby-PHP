// Caches the app's own files so it opens instantly and works offline.
// Data sync is handled by Firebase, which keeps its own offline copy.
const CACHE = 'together-v7';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'fb.js', 'firebase-config.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first for the app's files (so updates show up), cache as a fallback.
// The Firebase SDK files are versioned, so they are served from cache first.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const sdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (!sameOrigin && !sdk) return;

  if (sdk) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});

// ---- Notifications ----
// Both the open app (postMessage) and push messages (sent by the Cloud Functions while the app is
// closed) come through show(), one at a time, so the same alert never rings twice.
const ua = self.navigator.userAgent;
// Safari (iPhone, iPad, Mac) requires every push to show a notification.
const strictPush = /iPhone|iPad|iPod/.test(ua) || (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|Android/.test(ua));
let queue = Promise.resolve();
const enqueue = (p) => (queue = queue.then(() => show(p)).catch(() => {}));

const splitNames = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);

async function show(p) {
  if (!p || !p.title) return;
  const reg = self.registration;
  const tag = p.tag || `t-${Date.now()}`;
  const old = (await reg.getNotifications({ tag }))[0];
  let { title, body } = p;
  let entries = splitNames(p.entries);
  let renotify = true;
  if (old) {
    const recent = Date.now() - (old.data?.ts || 0) < 3 * 60e3;
    if (p.kind === 'entries' && recent) {
      // Several things added to the same list: one notification that grows, one sound.
      const had = splitNames(old.data?.entries);
      const fresh = entries.filter((e) => !had.includes(e));
      if (!fresh.length) return;
      entries = [...had, ...fresh];
      renotify = false;
    } else if (p.kind !== 'test') {
      return; // already shown (by the app or by push)
    }
  }
  if (p.kind === 'entries') body = `${entries.join(', ')} → ${p.list || 'a list'}`;
  await reg.showNotification(title, {
    body, tag, renotify, silent: false,
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    vibrate: p.kind === 'reminder' ? [400, 150, 400, 150, 400, 150, 700] : [300, 120, 300],
    requireInteraction: p.kind === 'reminder',
    data: { ts: Date.now(), entries: entries.join('\n'), kind: p.kind },
  });
}

self.addEventListener('message', (e) => {
  if (e.data?.type === 'notify') e.waitUntil(enqueue(e.data.payload));
});

self.addEventListener('push', (e) => {
  let msg = {};
  try { msg = e.data ? e.data.json() : {}; } catch { msg = {}; }
  const p = msg.data || msg; // Firebase Cloud Messaging puts our fields under "data"
  e.waitUntil((async () => {
    // If the app is open on screen it plays its own sound, so skip the system one (not allowed on Safari).
    if (!strictPush) {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (wins.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    }
    await enqueue(p);
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
