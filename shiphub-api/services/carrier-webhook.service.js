
import { HttpError } from '../lib/http-error.js';

import { normalizeCarrierWebhook } from '../integrations/carriers/adapters/webhook-adapter.js';

import {
    publishShipmentWebhook,
} from '../queues/shipment-webhook.queue.js';

const SUPPORTED_STATUSES = new Set([
    'BOOKED', // Keep only if used internally before LABEL_CREATED
    'LABEL_CREATED',
    'PICKED_UP',
    'IN_TRANSIT',
    'AT_TRANSIT_HUB',
    'AT_DESTINATION_HUB',
    'OUT_FOR_DELIVERY',
    'DELIVERY_ATTEMPT_FAILED',
    'RETURN_INITIATED',
    'DELIVERED',
    'RETURNED',
    'CANCELLED',
    'ARRIVED_AT_FACILITY'
])

export async function handleCarrierWebhook({
    carrierCode,
    payload,
}) {
    // 1. Normalize carrier-specific payload.
    const event = normalizeCarrierWebhook(
        carrierCode,
        payload
    );

    // 2. Validate normalized event.
    if (
        typeof event.eventId !== 'string' ||
        !event.eventId.trim() ||
        typeof event.reference !== 'string' ||
        !event.reference.trim() ||
        typeof event.status !== 'string' ||
        typeof event.occurredAt !== 'string'
    ) {
        throw HttpError.badRequest(
            'Invalid carrier webhook payload'
        );
    }

    if (!Number.isFinite(Date.parse(event.occurredAt))) {
        throw HttpError.badRequest(
            'Invalid event timestamp'
        );
    }

    event.status = event.status.toUpperCase();

    if (!SUPPORTED_STATUSES.has(event.status)) {
        throw HttpError.badRequest(
            `Unsupported carrier status: ${event.status}`
        );
    }

    // 3. Publish normalized event.
    const message = {
        version: 1,
        type: 'SHIPMENT.TRACKING_UPDATED',
        carrierCode,
        receivedAt: new Date().toISOString(),
        event,
    };

    const result = await publishShipmentWebhook(message);

    // 4. Acknowledge webhook receipt.
    return {
        received: true,
        queued: true,
        messageId: result.messageId,
    };
}
