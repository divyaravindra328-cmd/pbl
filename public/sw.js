// Service worker for DSATM CANTEEN background & mobile Web Push alerts
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Order Ready for Pickup!',
    body: 'Your order is ready at the DSATM CANTEEN counter.',
    url: '/?tab=my-orders',
    orderId: 'latest',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = Object.assign(payload, parsed);
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const options = {
    body: payload.body,
    icon: '/images/canteen-icon-192.png',
    badge: '/images/canteen-icon-192.png',
    vibrate: [220, 100, 220, 100, 220],
    tag: `dsatm-canteen-${payload.orderId || 'ready'}`,
    renotify: true,
    requireInteraction: true,
    data: { url: payload.url || '/?tab=my-orders' },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/?tab=my-orders';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
