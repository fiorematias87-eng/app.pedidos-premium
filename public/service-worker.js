const showOrderNotification = async (notification = {}) => {
  const title = notification.title || 'Nuevo pedido';
  const data = notification.data || {};
  const orderId = notification.orderId || notification.order_id || data.orderId || null;
  const customerName = notification.customerName || notification.cliente_nombre || 'Cliente';
  const total = notification.totalFormatted || notification.total || '';
  const body = notification.body || `${customerName}${total ? ` - ${total}` : ''}`;
  const url = notification.url || data.url || (orderId
    ? `/admin?pedido=${encodeURIComponent(orderId)}`
    : '/admin');

  await self.registration.showNotification(title, {
    body,
    icon: '/icons/admin-192.svg',
    badge: '/icons/admin-192.svg',
    vibrate: [200, 100, 200],
    tag: orderId ? `pedido-${orderId}` : 'pedido-test',
    data: { url, orderId },
  });
};

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'SHOW_ORDER_NOTIFICATION') return;
  event.waitUntil(showOrderNotification(event.data.notification));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    console.error('No se pudo interpretar el mensaje push:', error);
  }

  event.waitUntil(showOrderNotification(payload.notification || payload));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const notificationData = event.notification.data || {};
    const target = new URL(notificationData.url || '/admin', self.location.origin);
    if (target.origin !== self.location.origin) {
      target.href = new URL('/admin', self.location.origin).href;
    }

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existingWindow = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existingWindow) {
      const navigatedWindow = await existingWindow.navigate(target.href);
      await (navigatedWindow || existingWindow).focus();
      return;
    }

    await self.clients.openWindow(target.href);
  })());
});
