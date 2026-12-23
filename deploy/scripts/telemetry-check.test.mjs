// The telemetry checks must fail when telemetry is missing: empty is never a pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    EXPECTED_METRICS, LOG_GROUPS, SERVICES,
    linesPerLogGroup, missing, segmentsPerService, totalsPerMetric,
} from './telemetry-check.mjs';

const row = (group, lines) => [{ field: '@log', value: `123456789012:${group}` }, { field: 'lines', value: String(lines) }];
const segment = (name) => ({ Document: JSON.stringify({ name, id: 'x' }) });

test('no log lines at all means every log group is missing', () => {
    assert.deepEqual(missing(linesPerLogGroup([]), LOG_GROUPS), LOG_GROUPS);
});

test('one silent log group is named', () => {
    const rows = LOG_GROUPS.filter((g) => g !== '/shiphub/carrier-worker').map((g) => row(g, 3));
    assert.deepEqual(missing(linesPerLogGroup(rows), LOG_GROUPS), ['/shiphub/carrier-worker']);
    assert.deepEqual(missing(linesPerLogGroup([...rows, row('/shiphub/carrier-worker', 13)]), LOG_GROUPS), []);
});

test('no traces means every service is missing; one missing service is named', () => {
    assert.deepEqual(missing(segmentsPerService([]), SERVICES), SERVICES);
    const traces = [{ Segments: SERVICES.filter((s) => s !== 'shiphub-tracking').map(segment) }];
    assert.deepEqual(missing(segmentsPerService(traces), SERVICES), ['shiphub-tracking']);
});

test('a worker segment counts for the service in its metadata, not its operation name', () => {
    const worker = { Document: JSON.stringify({ name: 'webhook.deliver', metadata: { default: { 'otel.resource.service.name': 'shiphub-carrier-worker' } } }) };
    assert.deepEqual(segmentsPerService([{ Segments: [worker] }]), { 'shiphub-carrier-worker': 1 });
    assert.deepEqual(segmentsPerService([{ Segments: [segment('webhook.deliver')] }]), { 'webhook.deliver': 1 });
});

test('an unreadable segment document is ignored, not counted', () => {
    assert.deepEqual(segmentsPerService([{ Segments: [{ Document: 'not json' }] }]), {});
});

test('no CloudWatch data points, or only zeros, is a failure for every expected metric', () => {
    const names = EXPECTED_METRICS.map((m) => m.what);
    assert.deepEqual(missing(totalsPerMetric([]), names), names);
    const zeros = EXPECTED_METRICS.map((_, i) => ({ Id: `m${i}`, Values: [0, 0] }));
    assert.deepEqual(missing(totalsPerMetric(zeros), names), names);
});

test('counters are summed, `up` takes the maximum', () => {
    const results = EXPECTED_METRICS.map((m, i) => ({ Id: `m${i}`, Values: m.name === 'up' ? [1, 1, 1] : [1, 0, 2] }));
    const totals = totalsPerMetric(results);
    assert.equal(totals['order created'], 3);
    assert.equal(totals['shiphub-api reporting'], 1);
    assert.deepEqual(missing(totals, EXPECTED_METRICS.map((m) => m.what)), []);
});
