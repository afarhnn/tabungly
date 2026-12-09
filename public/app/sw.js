const CACHE = 'tabungly-v113';
const SHELL = [
  '/app/',
  '/app/index.html',
  '/app/styles.css?v=113',
  '/app/tw.css?v=113',
  '/app/app.js?v=113',
  '/app/fonts/material-symbols-outlined.woff2',
  '/app/manifest.webmanifest',
  '/app/icons/icon-192.png?v=3',
  '/app/icons/icon-512.png?v=3',
  '/app/icons/logo.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // API selalu dari jaringan: data keuangan harus segar.
  if (url.pathname.startsWith('/api/')) return;
  if (url.origin === self.location.origin) {
    // Jaringan dulu untuk berkas aplikasi sendiri: mencegah campuran versi basi
    // (gejala lama: tampilan rusak karena HTML/CSS/JS dari versi berbeda).
    // Cache hanya dipakai sebagai cadangan saat luring.
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }
  // Lintas asal (font Google): cache dulu agar cepat.
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }))
  );
});

/* Web Push (Fase 5): pengingat Perlu dicek dari server. Payload JSON
   {title, body, url} dibuat PushService di server. */
self.addEventListener('push', (e) => {
  let data = { title: 'Tabungly', body: 'Ada hal yang perlu dicek di Tabungly.' };
  try {
    if (e.data) data = Object.assign(data, e.data.json());
  } catch (err) { /* payload bukan JSON: pakai bawaan */ }
  e.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: '/app/icons/icon-192.png?v=3',
    badge: '/app/icons/icon-192.png?v=3',
    data: { url: data.url || '/app/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/app/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.includes('/app') && 'focus' in w) return w.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
