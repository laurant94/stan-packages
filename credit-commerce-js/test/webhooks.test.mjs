import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import {
  ALL_EVENT_TYPES, DEFAULT_REPLAY_TTL, EventType, InMemoryReplayStore, SHORT_REQUEST_EVENTS, ShopOrderState, WebhookVerificationError,
  canDeliver, claimOnce, isRefused, shopState, signWebhook, verifyWebhook,
} from '../dist/esm/index.js';
import { fixture, fixtureFiles, fixturePath } from './helpers.mjs';

const TS = 1798818472;

const vectors = fixture('webhooks/signature-vectors.json');
for (const c of vectors.cases) {
  test(`shared signature vector: ${c.name}`, () => {
    const headers = { 'X-Signature': c.signature, 'X-Timestamp': String(c.timestamp) };
    if (c.expected === 'valid') {
      assert.equal(verifyWebhook(c.body, headers, vectors.secret, { tolerance: vectors.tolerance, now: c.now }).type, EventType.RequestDisbursed);
      assert.equal(verifyWebhook(Buffer.from(c.body), headers, vectors.secret, { tolerance: vectors.tolerance, now: c.now }).type, EventType.RequestDisbursed);
    } else {
      assert.throws(() => verifyWebhook(c.body, headers, vectors.secret, { tolerance: vectors.tolerance, now: c.now }), (e) => e instanceof WebhookVerificationError && e.reason === c.expected);
    }
  });
}

for (const file of fixtureFiles('webhooks').filter((f) => !f.endsWith('signature-vectors.json'))) {
  test(`event fixture ${file} verifies and parses`, () => {
    const f = JSON.parse(readFileSync(fixturePath(file), 'utf8'));
    const e = verifyWebhook(f.body, f.headers, f.secret, { now: TS });
    assert.equal(e.id, f.headers['X-Event-Id']);
    assert.equal(e.type, f.headers['X-Event-Type']);
    assert.ok(ALL_EVENT_TYPES.includes(e.type));
    assert.equal(e.requestRef.id, '9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e');
    assert.equal(e.requestRef.orderReference, 'CMD-2026-001542');
    assert.equal(e.deliveryAttempt, 1);
    if (SHORT_REQUEST_EVENTS.includes(e.type)) assert.equal(e.request, null);
    else {
      assert.notEqual(e.request, null);
      assert.equal(e.request.links, null);
      assert.equal(e.request.status, e.requestRef.status);
    }
  });
}

test('typed payloads', () => {
  const v = (name) => { const f = fixture(`webhooks/${name}.json`); return verifyWebhook(f.body, f.headers, f.secret, { now: TS }); };
  let e = v('demande-debloquee');
  assert.equal(canDeliver(e.request), false);
  assert.equal(shopState(e.request), ShopOrderState.PaidHoldShipment);
  assert.equal(canDeliver(v('demande-livraison-autorisee').request), true);
  e = v('demande-refusee');
  assert.equal(isRefused(e.request), true);
  assert.equal(e.request.decision.reason, 'non_eligible');
  assert.equal(v('demande-echec-deblocage').request.failure.code, 'solde_insuffisant');
  assert.equal(v('adhesion-creee').membership.status, 'en_attente_validation');
  e = v('retour-effectue');
  assert.equal(e.return.amount, 100000);
  assert.equal(e.requestRef.status, 'retour_partiel');
  e = v('credit-solde');
  assert.equal(e.creditSettledAt, '2027-07-01T09:00:00+00:00');
  assert.equal(e.requestRef.status, 'soldee');
  e = v('echeance-payee');
  assert.equal(e.instalment.status, 'reglee');
  assert.equal(e.instalment.late, false);
  e = v('echeance-en-retard');
  assert.equal(e.instalment.daysLate, 3);
  assert.equal(e.instalment.remainingDue, 46590);
});

test('Headers object and lower-case / array headers (Express, fetch)', () => {
  const f = fixture('webhooks/demande-creee.json');
  assert.equal(verifyWebhook(f.body, new Headers(f.headers), f.secret, { now: TS }).id, f.headers['X-Event-Id']);
  const express = Object.fromEntries(Object.entries(f.headers).map(([k, v]) => [k.toLowerCase(), [v]]));
  assert.equal(verifyWebhook(new TextEncoder().encode(f.body), express, f.secret, { now: TS }).id, f.headers['X-Event-Id']);
});

test('missing headers, invalid timestamp, event id mismatch, invalid payload', () => {
  const f = fixture('webhooks/demande-creee.json');
  const reason = (fn) => { try { fn(); return null; } catch (e) { assert.ok(e instanceof WebhookVerificationError); return e.reason; } };
  assert.equal(reason(() => verifyWebhook(f.body, { 'X-Timestamp': '1' }, f.secret)), 'missing_header');
  assert.equal(reason(() => verifyWebhook('{}', { 'X-Signature': 'sha256=00', 'X-Timestamp': 'abc' }, 's')), 'invalid_timestamp');
  assert.equal(reason(() => verifyWebhook(f.body, { ...f.headers, 'X-Event-Id': '00000000-0000-4000-8000-999999999999' }, f.secret, { now: TS })), 'event_id_mismatch');
  const body = '{"hello":"world"}';
  assert.equal(reason(() => verifyWebhook(body, { 'X-Signature': signWebhook('whsec_x', TS, body), 'X-Timestamp': String(TS) }, 'whsec_x', { now: TS })), 'invalid_payload');
});

test('replay protection with X-Event-Id', async () => {
  const f = fixture('webhooks/demande-debloquee.json');
  let now = TS;
  const store = new InMemoryReplayStore(() => now);
  const event = verifyWebhook(f.body, f.headers, f.secret, { now: TS });
  assert.equal(await claimOnce(event, store), true);
  const replayTs = TS + 3600;
  const replay = verifyWebhook(f.body, { 'X-Signature': signWebhook(f.secret, replayTs, f.body), 'X-Timestamp': String(replayTs), 'X-Event-Id': event.id }, f.secret, { now: replayTs });
  assert.equal(await claimOnce(replay, store), false);
  now += DEFAULT_REPLAY_TTL + 1;
  assert.equal(await claimOnce(replay, store), true);
});

test('signature formula of the doc', () => {
  assert.equal(signWebhook('whsec_abc', 1700000000, '{}'), 'sha256=' + createHmac('sha256', 'whsec_abc').update('1700000000.{}').digest('hex'));
});
