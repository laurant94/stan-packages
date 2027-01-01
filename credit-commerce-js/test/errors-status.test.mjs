import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALL_STATUSES, ApiError, BusinessRuleError, BusinessRuleReason, CreditCommerceClient, CreditCommerceError, PLATFORM_STATES, ShopOrderState, ValidationError,
  canCancel, canReturn, generateIdempotencyKey, isFinal, isRefused, isValidIdempotencyKey, shopStateFor, statusEvent,
} from '../dist/esm/index.js';
import { fixture, fixtureFiles, fixturePath, mockFetch } from './helpers.mjs';

for (const file of fixtureFiles('errors')) {
  test(`shared error fixture ${file}`, async () => {
    const f = JSON.parse(readFileSync(fixturePath(file), 'utf8'));
    const fetch = mockFetch().json(f.status, f.body, f.headers);
    const client = new CreditCommerceClient({ baseUrl: 'https://sig.imf.example/api/externe/v1', apiKey: 'k', maxRetries: 0, fetch });
    await assert.rejects(client.getRequest('9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e'), (e) => {
      assert.ok(e instanceof ApiError && e instanceof CreditCommerceError);
      assert.equal(e.kind, f.expected.kind);
      assert.equal(e.code, f.body.error.code);
      assert.equal(e.message, f.body.error.message);
      assert.equal(e.httpStatus, f.status);
      assert.deepEqual(e.details, f.body.error.details ?? {});
      assert.equal(e.retryAfter, f.expected.retryAfter);
      return true;
    });
  });
}

test('validation field errors and business rule reason', async () => {
  const fetch = mockFetch().json(422, fixture('errors/validation.json').body).json(409, fixture('errors/business-rule-cancel.json').body);
  const client = new CreditCommerceClient({ baseUrl: 'https://sig.imf.example/api/externe/v1', apiKey: 'k', fetch });
  await assert.rejects(client.getOffers({ amount: 0 }), (e) => e instanceof ValidationError && e.fieldErrors.montant[0] === 'Le champ montant doit être un nombre.' && Object.keys(e.fieldErrors).length === 3);
  await assert.rejects(client.cancelRequest('x'), (e) => e instanceof BusinessRuleError && e.reason === BusinessRuleReason.CANCELLATION_IMPOSSIBLE && e.currentStatus === 'livraison_autorisee');
});

test('request id kept when the server provides one; unknown codes fall back to ApiError', async () => {
  const fetch = mockFetch()
    .json(500, { success: false, error: { code: 'ERREUR_INTERNE', message: 'x' } }, { 'X-Request-Id': 'req-123' })
    .json(405, { success: false, error: { code: 'METHODE_NON_AUTORISEE', message: 'x' } });
  const client = new CreditCommerceClient({ baseUrl: 'https://sig.imf.example/api/externe/v1', apiKey: 'k', maxRetries: 0, fetch });
  await assert.rejects(client.getCharter(), (e) => e.requestId === 'req-123' && e.retryable === true && e.kind === 'server');
  await assert.rejects(client.getCharter(), (e) => e.constructor === ApiError && e.kind === 'api' && e.retryable === false);
});

test('status helpers match the shared status table', () => {
  const spec = fixture('statuses.json');
  assert.deepEqual([...ALL_STATUSES], Object.keys(spec.statuses));
  for (const [status, expected] of Object.entries(spec.statuses)) {
    assert.equal(isFinal(status), expected.final, `${status} final`);
    assert.equal(isRefused(status), expected.refused, `${status} refused`);
    assert.equal(canCancel(status), expected.cancellable, `${status} cancellable`);
    assert.equal(canReturn(status), expected.returnable, `${status} returnable`);
    assert.equal(statusEvent(status), expected.event, `${status} event`);
    assert.equal(shopStateFor(status, false), expected.shop_state, `${status} shop`);
    assert.equal(shopStateFor(status, true), expected.shop_state_if_delivery_authorized ?? expected.shop_state, `${status} shop (delivery)`);
  }
  assert.deepEqual(Object.values(ShopOrderState), Object.keys(spec.shop_states));
  assert.deepEqual(PLATFORM_STATES, spec.shop_states);
  assert.equal(isFinal('statut_futur'), false);
  assert.equal(shopStateFor('statut_futur', true), null);
});

test('idempotency keys', () => {
  const key = generateIdempotencyKey();
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(key, generateIdempotencyKey());
  assert.ok(isValidIdempotencyKey('cmd-1542-essai-1'));
  assert.ok(isValidIdempotencyKey('a.b_c:d-e'));
  for (const bad of ['short', 'a'.repeat(101), 'with space 123', 'accentué-12345']) assert.ok(!isValidIdempotencyKey(bad), bad);
});
