
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
    loginSeller,
    graphql,
    getApiUrl,
} from './helpers/api-client.mjs';

const BASE_URL = getApiUrl();

const ITEM_ID = process.env.E2E_ITEM_ID;
const FORBIDEN_ITEM = process.env.E2E_FORBIDEN_ITEM;

const CARRIER_CODE = process.env.E2E_CARRIER_CODE ?? 'MOCK_EXPRESS';

// Same GraphQL query used by your frontend.
const SHIPPING_RATES = `
    mutation GetShippingRates($input: ShippingRateInput!) {
        getShippingRates(input: $input) {
            itemId
            totalQuotes
            successfulCarriers
            failedCarriers
            completedAt
            results {
                carrier
                status
                responseTimeMs
                rates {
                    quoteId
                    carrier
                    carrierName
                    service
                    serviceName
                    pricePaise
                    currency
                    minDays
                    maxDays
                    expiresAt
                }
            }
        }
    }
`;

// Same GraphQL mutation used by your frontend.
const PURCHASE_LABEL = `
    mutation PurchaseShippingLabel($input: PurchaseShippingLabelInput!) {
        purchaseShippingLabel(input: $input) {
            id
            shipmentId
            itemId
            carrierName
            trackingNumber
            labelUrl
            service
            pricePaise
            currency
            status
        }
    }
`;

    before(async () => {
        assert.ok(ITEM_ID, 'E2E_ITEM_ID is required');

        assert.ok(
            process.env.E2E_SELLER_EMAIL,
            'E2E_SELLER_EMAIL is required'
        );

        assert.ok(
            process.env.E2E_SELLER_PASSWORD,
            'E2E_SELLER_PASSWORD is required'
        );

        const health = await fetch(`${BASE_URL}/health`);

        assert.equal(health.status, 200, 'ShipHub API is not healthy');

        await loginSeller();
    });

    test('seller can search shipping rates and purchase a label', async () => {
        // 1. Search carrier rates.
        const rateData = await graphql(SHIPPING_RATES, {
            input: {
                itemId: ITEM_ID,
            },
        });

        const rateSearch = rateData.getShippingRates;

        // Print actual response when debugging.
        console.dir(rateSearch, { depth: null });

        assert.ok(rateSearch, 'Shipping rate search returned null');

        assert.equal(rateSearch.itemId, ITEM_ID);

        assert.ok(
            Array.isArray(rateSearch.results),
            'Carrier results must be an array'
        );

        // 2. Collect rates from successful carriers.
        const allRates = rateSearch.results.flatMap(
            (result) => result.rates ?? []
        );

        assert.ok(
            rateSearch.totalQuotes > 0,
            `No quotes returned. Carrier results: ${JSON.stringify(
                rateSearch.results,
                null,
                2
            )}`
        );

        assert.ok(
            allRates.length > 0,
            'No individual carrier rates were returned'
        );

        // 3. Select the requested carrier.
        const carrierResult = rateSearch.results.find(
            (result) => result.carrier === CARRIER_CODE
        );

        assert.ok(
            carrierResult,
            `Carrier ${CARRIER_CODE} was not returned`
        );

        assert.equal(
            carrierResult.status,
            'SUCCESS',
            `Carrier failed: ${JSON.stringify(carrierResult)}`
        );

        assert.ok(
            carrierResult.rates.length > 0,
            `No rates available from ${CARRIER_CODE}`
        );

        const selectedRate = carrierResult.rates[0];

        assert.ok(selectedRate.quoteId);
        assert.ok(selectedRate.carrier);
        assert.ok(selectedRate.carrierName);

        console.log('Selected rate:', selectedRate);

        // 4. Purchase shipping label.
        const idempotencyKey = `e2e-${randomUUID()}`;

        const purchaseData = await graphql(PURCHASE_LABEL, {
            input: {
                quoteId: selectedRate.quoteId,
                idempotencyKey,
            },
        });

        const label = purchaseData.purchaseShippingLabel;

        // 5. Verify returned label.
        assert.ok(label, 'Shipping label response is null');

        assert.ok(label.id, 'Missing shipment database ID');
        assert.ok(label.shipmentId, 'Missing shipment reference');
        assert.ok(label.trackingNumber, 'Missing tracking number');

        assert.equal(label.itemId, ITEM_ID);

        assert.equal(
            label.carrierName,
            selectedRate.carrierName
        );

        assert.equal(
            label.service,
            selectedRate.service
        );

        assert.equal(
            label.pricePaise,
            selectedRate.pricePaise
        );

        assert.ok(label.status, 'Missing shipment status');

        console.log('\nShipping label purchased successfully:');

        console.table({
            shipmentId: label.shipmentId,
            trackingNumber: label.trackingNumber,
            carrier: label.carrierName,
            service: label.service,
            pricePaise: label.pricePaise,
            status: label.status,
        });
    });

    test('seller gets 403 / FORBIDDEN when requesting shipping rates for another seller item', async () => {
        assert.ok(
            FORBIDEN_ITEM,
            'E2E_FORBIDDEN_ITEM_ID (or E2E_FORBIDEN_ITEM) is required'
        );

        const { accessToken } = await loginSeller();

        const response = await fetch(`${BASE_URL}/graphql`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
                query: SHIPPING_RATES,
                variables: {
                    input: {
                        itemId: FORBIDEN_ITEM,
                    },
                },
            }),
        });

        const body = await response.json();

        // Check HTTP status (403 if your server sets HTTP status, or 200 if standard GraphQL)
        assert.ok(
            response.status === 403 || response.status === 200,
            `Unexpected HTTP status ${response.status}: ${JSON.stringify(body)}`
        );

        // Verify GraphQL returned an error with FORBIDDEN / 403 code
        assert.ok(
            Array.isArray(body.errors) && body.errors.length > 0,
            `Expected GraphQL errors for forbidden item, got: ${JSON.stringify(body)}`
        );

        const firstError = body.errors[0];
        const errorCode = firstError.extensions?.code ?? firstError.extensions?.status;

        assert.ok(
            response.status === 403 ||
                errorCode === 'FORBIDDEN' ||
                errorCode === 403 ||
                /forbidden|not authorized|permission/i.test(firstError.message),
            `Expected FORBIDDEN / 403 error, got: ${JSON.stringify(firstError)}`
        );
});

