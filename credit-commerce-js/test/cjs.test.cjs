// CommonJS build smoke test.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sdk = require('../dist/cjs/index.js');

test('CJS build exposes the same API', () => {
  assert.equal(typeof sdk.CreditCommerceClient, 'function');
  assert.equal(typeof sdk.verifyWebhook, 'function');
  assert.equal(typeof sdk.verifyDirectory, 'function');
  assert.equal(sdk.RequestStatus.Disbursed, 'debloquee');
  assert.equal(sdk.VERSION, '0.1.1');
  assert.ok(new sdk.ValidationError('x', { httpStatus: 422, code: 'ERREUR_VALIDATION' }) instanceof sdk.CreditCommerceError);
});
