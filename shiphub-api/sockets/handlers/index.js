import { registerTrackingHandlers } from './tracking-handler.js';
import { registerItemHandlers } from './item-handler.js';

export function registerSocketHandlers(io, socket) {
  registerTrackingHandlers(io, socket);
  registerItemHandlers(io, socket);
}
