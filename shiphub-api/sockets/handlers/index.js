import { registerTrackingHandlers } from './handlers/tracking.handler.js';

export function registerSocketHandlers(io, socket) {
  registerTrackingHandlers(io, socket);
}
