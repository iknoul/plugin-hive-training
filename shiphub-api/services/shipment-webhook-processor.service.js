
import { logger } from '../lib/logger.js';

import {
    findShipmentByCarrierReference,
    applyCarrierWebhookEvent,
} from '../repositories/shipment.repository.js';

import {
    syncOrderItemShipmentStatus,
} from '../repositories/order.repository.js';

import {
    notifyItemUpdated,
} from './notify-api-socket.worker.service.js';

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
    if (!message || typeof message !== 'object') {
        throw new Error('Invalid webhook message');
    }

    if (message.version !== 1) {
        throw new Error('Unsupported webhook version');
    }

    if (message.type !== 'SHIPMENT.TRACKING_UPDATED') {
        throw new Error('Unsupported webhook type');
    }

    const { carrierCode, event } = message;

    if (!carrierCode || typeof carrierCode !== 'string') {
        throw new Error('Invalid carrier code');
    }

    if (!event || typeof event !== 'object') {
        throw new Error('Invalid tracking event');
    }

    if (
        !event.eventId ||
        !event.reference ||
        !event.status ||
        !event.occurredAt
    ) {
        throw new Error('Missing required tracking event fields');
    }

    if (!Number.isFinite(Date.parse(event.occurredAt))) {
        throw new Error('Invalid tracking event timestamp');
    }

    const normalizedCarrierCode = carrierCode.toUpperCase();
    const normalizedCarrierStatus = event.status.toUpperCase();

    const status = STATUS_MAP[normalizedCarrierStatus];

    if (!status) {
        throw new Error(
            `Unsupported carrier status: ${event.status}`
        );
    }

    const shipment = await findShipmentByCarrierReference({
        carrierCode: normalizedCarrierCode,
        reference: event.reference,
    });

    if (!shipment) {
        throw new Error(
            `Shipment reference not found: ${event.reference}`
        );
    }

    // Additional validation if the carrier provides its shipment ID.
    if (
        shipment.carrierShipmentId &&
        event.carrierShipmentId &&
        shipment.carrierShipmentId !== event.carrierShipmentId
    ) {
        throw new Error('Webhook carrier shipment ID mismatch');
    }

    const result = await applyCarrierWebhookEvent({
        shipmentId: shipment.id,
        carrierCode: normalizedCarrierCode,
        event,
        status,
    });

    if (!result) {
        throw new Error(`Shipment not found: ${shipment.id}`);
    }

    const updatedShipment = result.shipment;

    // Intentionally run this even for duplicate PostgreSQL events.
    // It allows recovery if PostgreSQL committed but MongoDB failed
    // before the SQS message was acknowledged.
    await syncOrderItemShipmentStatus({
        orderId: updatedShipment.orderId,
        itemId: updatedShipment.itemId,
        sellerId: updatedShipment.sellerId,
        shipmentStatus: updatedShipment.status,
    });

    await notifyItemUpdated({
        sellerId: updatedShipment.sellerId,
        orderId: updatedShipment.orderId,
        item: {
            id: updatedShipment.itemId,
            status: updatedShipment.status,
            trackingNumber: updatedShipment.trackingNumber,
        },
    });

    logger.info('Shipment webhook processed', {
        shipmentId: updatedShipment.id,
        eventId: event.eventId,
        carrierCode: normalizedCarrierCode,
        status: updatedShipment.status,
        duplicate: result.duplicate,
    });

    return {
        shipmentId: updatedShipment.id,
        eventId: event.eventId,
        duplicate: result.duplicate,
    };
}
