/* Service Worker for Firebase Cloud Messaging Web Push (EQUUS) */
'use strict';

function sanitizeActionUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/';
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'EQUUS', body: event.data.text() } };
  }

  const notification = payload.notification || {};
  const data = payload.data || {};
  const fcmOptions = payload.fcmOptions || {};

  const title = notification.title || data.title || 'EQUUS — Aviso';
  const body = notification.body || data.body || 'Tienes una nueva actualización en EQUUS.';
  const actionUrl = sanitizeActionUrl(data.actionUrl || fcmOptions.link || '/');
  const category = typeof data.category === 'string' && data.category ? data.category : 'equus-general';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: notification.icon || '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `equus-${category}`,
      renotify: true,
      data: {
        actionUrl,
        category,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const actionUrl = sanitizeActionUrl(event.notification?.data?.actionUrl || '/');
  const targetUrl = new URL(actionUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((focusedClient) => {
            if (focusedClient && 'navigate' in focusedClient) {
              return focusedClient.navigate(targetUrl);
            }
            return focusedClient;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
