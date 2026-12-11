import { logger } from "../../lib/logger.js";

export function registerItemHandlers(io, socket) {
  const rawSellerId = socket.user?.sellerId ?? socket.user?.id ?? socket.user?.sub;
  const sellerId = rawSellerId !== null ? String(rawSellerId) : null;

  socket.on('seller:items:subscribe', (ack) => {
    if (!sellerId) {
      logger.warn(
        `[Socket] Subscribe rejected for ${socket.id}: missing sellerId on socket.user`,
        socket.user
      );
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Missing sellerId in auth context' });
      }
      return;
    }

    const room = `seller:${sellerId}`;
    socket.join(room);

    logger.debug(`[Socket] ${socket.id} subscribed to ${room} | Active rooms:`, [...socket.rooms]);

    if (typeof ack === 'function') {
      ack({ ok: true, room });
    }
  });

  socket.on('seller:items:unsubscribe', (ack) => {
    if (!sellerId) return;

    const room = `seller:${sellerId}`;
    socket.leave(room);

    logger.debug(`[Socket] ${socket.id} unsubscribed from ${room}`);

    if (typeof ack === 'function') {
      ack({ ok: true, room });
    }
  });

  // Room for individual order detail pages
  socket.on('order:subscribe', (orderId, ack) => {
    if (typeof orderId !== 'string' || !orderId.trim()) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Invalid orderId' });
      }
      return;
    }

    const room = `order:${orderId.trim()}`;
    socket.join(room);

    logger.debug(`[Socket] ${socket.id} subscribed to ${room}`);

    if (typeof ack === 'function') {
      ack({ ok: true, room });
    }
  });

  socket.on('order:unsubscribe', (orderId, ack) => {
    if (typeof orderId !== 'string' || !orderId.trim()) return;

    const room = `order:${orderId.trim()}`;
    socket.leave(room);

    logger.debug(`[Socket] ${socket.id} unsubscribed from ${room}`);

    if (typeof ack === 'function') {
      ack({ ok: true, room });
    }
  });
}
