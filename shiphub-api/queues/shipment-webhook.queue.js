
import {
    SendMessageCommand,
    ReceiveMessageCommand,
    DeleteMessageCommand,
} from '@aws-sdk/client-sqs';

import { sqsClient as sqs } from '../config/aws.js';

const QUEUE_URL = process.env.SHIPMENT_WEBHOOK_QUEUE_URL;

export async function publishShipmentWebhook(event) {
    const command = new SendMessageCommand({
        QueueUrl: QUEUE_URL,
        MessageBody: JSON.stringify(event),
    });

    const result = await sqs.send(command);

    return {
        messageId: result.MessageId,
    };
}

export async function receiveShipmentWebhooks({
    maxMessages = 1,
    waitTimeSeconds = 20,
    visibilityTimeout = 30,
    abortSignal,
} = {}) {
    const command = new ReceiveMessageCommand({
        QueueUrl: QUEUE_URL,
        MaxNumberOfMessages: Math.min(maxMessages, 10),
        WaitTimeSeconds: waitTimeSeconds,
        VisibilityTimeout: visibilityTimeout,
        MessageAttributeNames: ['All'],
    });

    const result = await sqs.send(command, {
        abortSignal,
    });

    return result.Messages ?? [];
}

export async function acknowledgeShipmentWebhook(receiptHandle) {
    if (!receiptHandle) {
        throw new Error('SQS receipt handle is required');
    }

    await sqs.send(
        new DeleteMessageCommand({
            QueueUrl: QUEUE_URL,
            ReceiptHandle: receiptHandle,
        })
    );
}
