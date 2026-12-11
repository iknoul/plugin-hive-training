export function registerTrackingHandlers(io, socket) {
  // Client subscribes to updates for a specific shipment/order
  socket.on('tracking:subscribe', (trackingReference) => {
    if (typeof trackingReference === 'string' && trackingReference.trim()) {
      socket.join(`shipment:${trackingReference}`);
    }
  });

  socket.on('tracking:unsubscribe', (trackingReference) => {
    socket.leave(`shipment:${trackingReference}`);
  });
}
