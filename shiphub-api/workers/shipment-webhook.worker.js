
import { setTimeout as sleep } from 'node:timers/promises';

import {
    receiveShipmentWebhooks,
    acknowledgeShipmentWebhook,
} from '../queues/shipment-webhook.queue.js';

import {
    processShipmentWebhook,
} from '../services/shipment-webhook-processor.service.js';

import { logger } from '../lib/logger.js';

export function startShipmentWebhookWorker({
    concurrency = Number(
        process.env.SHIPMENT_WEBHOOK_CONCURRENCY ?? 3
    ),
    visibilityTimeout = 30,
} = {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
        throw new TypeError(
            'Invalid shipment webhook concurrency'
        );
    }

    if (
        !Number.isInteger(visibilityTimeout) ||
        visibilityTimeout < 1
    ) {
        throw new TypeError(
            'Invalid SQS visibility timeout'
        );
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function workerLoop(workerNumber) {
        while (!signal.aborted) {
            try {
                const messages = await receiveShipmentWebhooks({
                    maxMessages: 1,
                    waitTimeSeconds: 20,
                    visibilityTimeout,
                    abortSignal: signal,
                });

                for (const message of messages) {
                    if (signal.aborted) break;

                    try {
                        if (!message.Body || !message.ReceiptHandle) {
                            throw new Error(
                                'Invalid SQS message structure'
                            );
                        }

                        const payload = JSON.parse(message.Body);

                        const result = await processShipmentWebhook(
                            payload
                        );

                        // Delete only after both databases succeed.
                        await acknowledgeShipmentWebhook(
                            message.ReceiptHandle
                        );

                        logger.info(
                            'Shipment webhook acknowledged',
                            {
                                worker: workerNumber,
                                messageId: message.MessageId,
                                eventId: result.eventId,
                                shipmentId: result.shipmentId,
                                duplicate: result.duplicate,
                            }
                        );
                    } catch (error) {
                        // Never delete failed messages.
                        // SQS will retry and eventually move
                        // repeatedly failing messages to the DLQ.
                        logger.error(
                            'Shipment webhook processing failed',
                            {
                                worker: workerNumber,
                                messageId: message.MessageId,
                                receiveCount:
                                    message.Attributes?.ApproximateReceiveCount,
                                error: error.message,
                            }
                        );
                    }
                }
            } catch (error) {
                if (signal.aborted) break;

                logger.error(
                    'Shipment webhook polling failed',
                    {
                        worker: workerNumber,
                        error: error.message,
                    }
                );

                try {
                    await sleep(1000, undefined, { signal });
                } catch {
                    // Expected during shutdown.
                }
            }
        }

        logger.info('Shipment webhook worker stopped', {
            worker: workerNumber,
        });
    }

    const workers = Array.from(
        { length: concurrency },
        (_, index) => workerLoop(index + 1)
    );

    logger.info('Shipment webhook workers started', {
        concurrency,
        visibilityTimeout,
    });

    return {
        async stop() {
            if (signal.aborted) return;

            controller.abort();

            await Promise.all(workers);

            logger.info('All shipment webhook workers stopped');
        },
    };
}
