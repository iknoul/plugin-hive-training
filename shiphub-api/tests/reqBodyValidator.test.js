import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReqBody } from '../validators/reqBody.validator.js';

const mockReq = (body) => ({ body });

describe('validateReqBody', () => {
    describe('happy path', () => {
        test('returns true for a valid plain object body with no options', () => {
            const req = mockReq({ name: 'Alice', age: 30, tags: ['admin'] });
            assert.equal(validateReqBody(req.body), true);
        });

        test('passes when required fields, schema types, and nested data are valid', () => {
            const req = mockReq({
                name: 'Alice',
                age: 30,
                tags: ['user', 'editor'],
                    meta: { active: true },
            });

            const options = {
                required: ['name', 'age'],
                schema: {
                name: 'string',
                age: 'number',
                tags: 'array',
                meta: 'object',
                },
            };

            assert.equal(validateReqBody(req.body, options), true);
        });

        test('skips schema type validation when optional fields are undefined or null', () => {
            const req = mockReq({ name: 'Alice', age: undefined, tags: null });
            const options = {
                schema: { name: 'string', age: 'number', tags: 'array' },
            };

            assert.equal(validateReqBody(req.body, options), true);
        });
    });

    describe('body shape', () => {
        for (const [label, req] of [
            ['undefined req', undefined],
            ['null req', null],
            ['missing body', {}],
            ['null body', mockReq(null)],
            ['string body', mockReq('hello')],
            ['array body', mockReq([1, 2, 3])],
        ]) {
        test(`rejects ${label}`, () => {
            assert.throws(
            () => validateReqBody(req.body),
            { message: 'Request body must be a valid JSON object' },
            );
        });
        }
    });

    describe('required fields', () => {
        for (const [label, value] of [
        ['missing', undefined],
        ['null', null],
        ['empty string', ''],
        ]) {
        test(`rejects required field that is ${label}`, () => {
            const req = mockReq({ email: value });
            assert.throws(
            () => validateReqBody(req.body, { required: ['email'] }),
            { message: 'email is required' },
            );
        });
        }

        test('allows falsy values like 0 or false for required fields', () => {
        const req = mockReq({ count: 0, active: false });
        assert.equal(validateReqBody(req.body, { required: ['count', 'active'] }), true);
        });
    });

    describe('schema type validation', () => {
        test('rejects non-array when array is expected', () => {
        assert.throws(
            () => validateReqBody(mockReq({ tags: 'not-an-array' }), { schema: { tags: 'array' } }),
            { message: 'tags must be an array' },
        );
        });

        for (const [label, badNumber] of [
        ['string', '42'],
        ['NaN', NaN],
        ['boolean', true],
        ]) {
        test(`rejects ${label} when number is expected`, () => {
            assert.throws(
            () => validateReqBody(mockReq({ age: badNumber }), { schema: { age: 'number' } }),
            { message: 'age must be a valid number' },
            );
        });
        }

        test('rejects non-string when string is expected', () => {
        assert.throws(
            () => validateReqBody(mockReq({ name: 123 }), { schema: { name: 'string' } }),
            { message: 'name must be a string' },
        );
        });

        for (const [label, badObject] of [
        ['array', []],
        ['string', 'obj'],
        ['number', 42],
        ]) {
        test(`rejects ${label} when object is expected`, () => {
            assert.throws(
            () => validateReqBody(mockReq({ meta: badObject }), { schema: { meta: 'object' } }),
            { message: 'meta must be an object' },
            );
        });
        }
    });

    describe('security & pattern scanning', () => {
        test('blocks script tags in top-level string values', () => {
        const req = mockReq({ bio: '<script>alert(1)</script>' });
        assert.throws(
            () => validateReqBody(req.body),
            { message: 'body.bio contains disallowed characters or patterns' },
        );
        });

        test('blocks basic HTML tags in deeply nested objects and arrays', () => {
        const req = mockReq({
            profile: {
            links: ['https://example.com', '<b>bad</b>'],
            },
        });
        assert.throws(
            () => validateReqBody(req.body),
            { message: 'body.profile.links[1] contains disallowed characters or patterns' },
        );
        });

        for (const operator of ['$where', '$ne', '$gt', '$lt', '$regex']) {
        test(`blocks NoSQL operator "${operator}" in values`, () => {
            const req = mockReq({ filter: operator });
            assert.throws(
            () => validateReqBody(req.body),
            { message: 'body.filter contains disallowed characters or patterns' },
            );
        });

        test(`blocks NoSQL operator "${operator}" in object keys`, () => {
            const req = mockReq({ query: { [operator]: 'admin' } });
            assert.throws(
            () => validateReqBody(req.body),
            { message: `body.query.${operator} contains disallowed characters or patterns` },
            );
        });
        }

        for (const key of ['constructor', 'prototype']) {
        test(`blocks dangerous prototype pollution key "${key}"`, () => {
            const req = mockReq({ [key]: { polluted: true } });
            assert.throws(
            () => validateReqBody(req.body),
            { message: `Invalid field key: ${key}` },
            );
        });
        }

        test('blocks __proto__ when defined as an own enumerable property', () => {
        const malicious = JSON.parse('{"__proto__": {"admin": true}}');
        assert.throws(
            () => validateReqBody(mockReq(malicious)),
            { message: 'Invalid field key: __proto__' },
        );
        });
    });

    describe('custom options (exemptFields & blockedPatterns)', () => {
        test('skips scanning default exempt fields (password, token, secret)', () => {
        const req = mockReq({
            password: '<script>$where</script>',
            token: '<div>abc</div>',
            secret: '$ne',
        });
        assert.equal(validateReqBody(req.body), true);
        });

        test('skips scanning custom exemptFields including nested objects inside them', () => {
        const req = mockReq({
            htmlContent: '<p>Hello <b>World</b></p>',
            normalField: 'Safe text',
        });
        assert.equal(validateReqBody(req.body, { exemptFields: ['htmlContent'] }), true);
        });

        test('enforces custom blockedPatterns instead of defaults', () => {
        const options = { blockedPatterns: [/FORBIDDEN/i] };

        // HTML is allowed because default patterns were overridden
        assert.equal(validateReqBody(mockReq({ note: '<b>Allowed</b>' }), options), true);

        // Custom pattern is blocked
        assert.throws(
            () => validateReqBody(mockReq({ note: 'This is forbidden' }), options),
            { message: 'body.note contains disallowed characters or patterns' },
        );
        });
    });
});
