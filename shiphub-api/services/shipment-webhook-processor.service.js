
import { logger } from '../lib/logger.js';

import {
    findShipmentByCarrierReference,
    applyCarrierWebhookEvent,
} from '../repositories/shipment.repository.js';

import {
    syncOrderItemShipmentStatus,
} from '../repositories/order.repository.js';

const STATUS_MAP = {
    LABEL_CREATED: 'BOOKED',
    BOOKED: 'BOOKED',

    PICKED_UP: 'IN_TRANSIT',
    IN_TRANSIT: 'IN_TRANSIT',
    ARRIVED_AT_FACILITY: 'IN_TRANSIT',
    DEPARTED_FACILITY: 'IN_TRANSIT',

    OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
    DELIVERED: 'DELIVERED',
    CANCELLED: 'CANCELLED',
};

export async function processShipmentWebhook(message) {
    // 1. Validate message envelope.
    if (
        message?.version !== 1 ||
        message?.type !== 'SHIPMENT.TRACKING_UPDATED' ||
        typeof message.carrierCode !== 'string' ||
        !message.event
    ) {
        throw new Error('Invalid shipment webhook message');
    }

    const { carrierCode, event } = message;

    if (
        typeof event.eventId !== 'string' ||
        typeof event.reference !== 'string' ||
        typeof event.status !== 'string' ||
        typeof event.occurredAt !== 'string'
    ) {
        throw new Error('Invalid normalized shipment event');
    }

    if (!Number.isFinite(Date.parse(event.occurredAt))) {
        throw new Error('Invalid shipment event timestamp');
    }

    const status = STATUS_MAP[event.status.toUpperCase()];

    if (!status) {
        throw new Error(
            `Unsupported carrier status: ${event.status}`
        );
    }

    console.log(event, carrierCode,event.reference )
    // 2. Find ShipHub's local shipment.
    const shipment = await findShipmentByCarrierReference({
        carrierCode,
        reference: event.reference,
    });

    if (!shipment) {
        // Retry: booking persistence may not have completed yet.
        throw new Error(
            `Shipment reference not found: ${event.reference}`
        );
    }

    // 3. Validate carrier tracking number.
    if (
        shipment.trackingNumber &&
        event.trackingNumber &&
        shipment.trackingNumber !== event.trackingNumber
    ) {
        throw new Error(
            'Webhook tracking number mismatch'
        );
    }

    // 4. Apply event in PostgreSQL.
    const result = await applyCarrierWebhookEvent({
        shipmentId: shipment.id,
        event,
        status,
    });

    if (!result) {
        throw new Error(
            `Shipment not found: ${shipment.id}`
        );
    }

    const updatedShipment = result.shipment;

    // 5. Synchronize MongoDB even for duplicate events.
    // PostgreSQL and MongoDB cannot share an atomic transaction.
    await syncOrderItemShipmentStatus({
        orderId: updatedShipment.orderId,
        itemId: updatedShipment.itemId,
        sellerId: updatedShipment.sellerId,
        shipmentStatus: updatedShipment.status,
    });

    logger.info('Shipment webhook processed', {
        shipmentId: updatedShipment.id,
        eventId: event.eventId,
        carrierCode,
        status: updatedShipment.status,
        duplicate: result.duplicate,
    });

    return {
        shipmentId: updatedShipment.id,
        eventId: event.eventId,
        duplicate: result.duplicate,
    };
}
