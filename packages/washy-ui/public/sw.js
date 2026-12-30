/* Washy Service Worker — Web Push (VAPID) + caché offline ligero del shell */
const SHELL_CACHE = 'washy-shell-v2';
const SHELL_ASSETS = ['/', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Nunca cachear /api/* ni sw.js para no servir sesiones ni datos viejos
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  const isImmutableAsset =
    url.pathname.startsWith('/_expo/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname.startsWith('/icons/');

  if (isImmutableAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Washy',
    body: 'Tienes una actualización en tu lavandería.',
    url: '/',
    tag: 'washy-nudge',
    requireInteraction: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag || 'washy-nudge',
      renotify: true,
      requireInteraction: Boolean(payload.requireInteraction),
      actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : undefined,
      data: { url: payload.url || '/', batchId: payload.batchId || null },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const batchId = data.batchId;
  const action = event.action || '';

  const openTarget = async () => {
    const targetUrl = new URL(data.url || '/', self.location.origin).toString();
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        client.navigate(targetUrl);
        return client.focus();
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(targetUrl);
    }
    return undefined;
  };

  if (batchId && (action === 'mark_hanging' || action === 'rinse_15')) {
    const body =
      action === 'mark_hanging'
        ? {
            status: 'DRYING',
            metadata: {
              location: 'CLOTHESLINE',
              dryingStartedAt: Date.now(),
              estimatedDryingMins: 240,
              needsHangingAlert: false,
            },
            unsetMetadataKeys: [
              'machineFinishedAt',
              'expectedMachineFinishAt',
              'removedFromWasherAt',
              'lastReconciliationAlertAt',
            ],
          }
        : {
            status: 'WASHING',
            metadata: {
              location: 'WASHER',
              washStartedAt: Date.now(),
              expectedMachineFinishAt: Date.now() + 15 * 60 * 1000,
              needsHangingAlert: false,
              lastAction: 'RINSE_15',
            },
            unsetMetadataKeys: ['machineFinishedAt', 'removedFromWasherAt', 'lastReconciliationAlertAt'],
          };

    event.waitUntil(
      fetch(`/api/batches/${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
        .then((res) => (res.ok ? undefined : openTarget()))
        .catch(() => openTarget())
    );
    return;
  }

  event.waitUntil(openTarget());
});
