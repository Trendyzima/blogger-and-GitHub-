const CACHE = 'testagram-shell-v1';
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/#/notifications', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) { await client.focus(); if ('navigate' in client) await client.navigate(target); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text() || 'You have new activity.' }; }
  event.waitUntil(self.registration.showNotification(payload.title || 'Testagram', {
    body: payload.body || 'You have new activity.', icon: payload.icon,
    badge: payload.badge, tag: payload.tag || 'testagram-notification',
    renotify: false, data: { url: payload.url || '/#/notifications' }
  }));
});
