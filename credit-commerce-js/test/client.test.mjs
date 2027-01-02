import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  AccessBlockedError, ConfigurationError, CreditCommerceClient, RateLimitError, ServerError, TransportError, UnexpectedResponseError, ValidationError,
  BusinessRuleError, NotFoundError, RequestStatus, ShopOrderState, USER_AGENT, canCancel, canDeliver, canReturn, isFinal, isPending, matchesOrder, shopState,
  isValidIdempotencyKey,
} from '../dist/esm/index.js';
import { fixture, mockFetch } from './helpers.mjs';

const BASE = 'https://sig.imf.example/api/externe/v1';
const ID = '9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e';
let fetch; let sleeps; let logs;

const client = (opts = {}) => new CreditCommerceClient({
  baseUrl: `${BASE}/`, apiKey: 'test-key-0000000000', fetch, logger: (e) => logs.push(e), sleep: async (ms) => { sleeps.push(ms); }, ...opts,
});

beforeEach(() => { fetch = mockFetch(); sleeps = []; logs = []; });

test('getOffers sends the documented request and maps the offer', async () => {
  fetch.json(200, fixture('api/offers.response.json'));
  const result = await client({ language: 'fr' }).getOffers({ amount: 300000, duration: 6 });
  const call = fetch.last();
  assert.equal(call.init.method, 'POST');
  assert.equal(call.url, `${BASE}/commerce/offres`);
  assert.equal(call.headers['x-api-key'], 'test-key-0000000000');
  assert.equal(call.headers['content-type'], 'application/json');
  assert.equal(call.headers['accept'], 'application/json');
  assert.equal(call.headers['accept-language'], 'fr');
  assert.equal(call.headers['user-agent'], USER_AGENT);
  assert.match(USER_AGENT, /^stan-credit-commerce-js\/0\.1\.1$/);
  assert.equal(call.headers['idempotency-key'], undefined);
  assert.equal(call.headers['x-device-id'], undefined);
  assert.equal(call.init.redirect, 'manual');
  assert.deepEqual(call.body, fixture('api/offers.request.json'));

  const offer = result.offers[0];
  assert.equal(offer.product.code, 'ACHAT-EN-LIGNE');
  assert.equal(offer.teg, 12.84);
  assert.equal(offer.financedAmount, 270000);
  assert.equal(offer.totalCost, 9540);
  assert.equal(offer.totalDue, 279540);
  assert.equal(offer.totalPurchaseAmount, 309540);
  assert.equal(offer.averageInstalment, 46590);
  assert.equal(offer.schedule.length, 6);
  assert.equal(offer.schedule[0].principal, 43890);
  assert.equal(offer.deliveryRule, 'immediate');
  assert.deepEqual(result.channels, ['application', 'page']);
  assert.deepEqual(result.raw, fixture('api/offers.response.json').data);
});

test('getOffers with exclusions', async () => {
  fetch.json(200, fixture('api/offers-excluded.response.json'));
  const result = await client().getOffers({ amount: 300000, product: 'ACHAT-EN-LIGNE', duration: 24 });
  assert.deepEqual(fetch.last().body, { montant: 300000, produit: 'ACHAT-EN-LIGNE', duree: 24 });
  assert.equal(result.offers.length, 0);
  assert.equal(result.excluded[0].reason, 'duree_non_autorisee');
  assert.equal(result.excluded[0].duration, 24);
});

test('createRequest generates an Idempotency-Key and maps the request', async () => {
  fetch.json(201, fixture('api/request-create.response.json'));
  const result = await client().createRequest({
    orderReference: 'CMD-2026-001542', amount: 300000, product: 'ACHAT-EN-LIGNE', duration: 6,
    items: [{ label: 'Réfrigérateur 200 L', quantity: 1, unitPrice: 300000, reference: 'SKU-REF-200' }],
    returnUrl: 'https://boutique.example/commande/1542/retour', channels: ['application', 'page'],
    customer: { lastName: 'KOFFI', firstName: 'Ama', phone: '+22900000000', email: 'ama.koffi@example.com' },
  });
  const call = fetch.last();
  assert.equal(call.url, `${BASE}/commerce/demandes`);
  assert.deepEqual(call.body, fixture('api/request-create.request.json'));
  assert.ok(isValidIdempotencyKey(call.headers['idempotency-key']));
  assert.equal(result.idempotencyKey, call.headers['idempotency-key']);
  assert.equal(result.replayed, false);
  const r = result.request;
  assert.equal(r.id, ID);
  assert.equal(r.status, RequestStatus.AwaitingCustomer);
  assert.ok(r.links.page.startsWith('https://sig.imf.example/achat-en-ligne/'));
  assert.ok(r.links.app.startsWith('client://achats/'));
  assert.equal(r.expiresAt, '2027-01-01T16:17:49+00:00');
  assert.equal(r.items[0].label, 'Réfrigérateur 200 L');
  assert.equal(r.offer.teg, 12.84);
  assert.equal(canDeliver(r), false);
  assert.equal(canCancel(r), true);
  assert.equal(isPending(r), true);
  assert.equal(shopState(r), ShopOrderState.PendingPayment);
  assert.equal(matchesOrder(r, 'CMD-2026-001542', 300000), true);
  assert.equal(matchesOrder(r, 'CMD-2026-001542', 299999), false);
  assert.equal(matchesOrder(r, 'CMD-OTHER'), false);
});

test('createRequest replay with own key, optional blocks omitted', async () => {
  fetch.json(200, fixture('api/request-create.response.json'), { 'Idempotent-Replay': 'true' });
  const result = await client().createRequest({ orderReference: 'CMD-2026-001542', amount: 300000, duration: 6, items: [{ label: 'x' }], returnUrl: 'https://boutique.example/r' }, { idempotencyKey: 'cmd-1542-essai-1' });
  assert.equal(fetch.last().headers['idempotency-key'], 'cmd-1542-essai-1');
  assert.equal(result.replayed, true);
  assert.equal(result.idempotencyKey, 'cmd-1542-essai-1');
  assert.deepEqual(Object.keys(fetch.last().body), ['reference_commande', 'montant', 'duree', 'articles', 'url_retour']);
  assert.deepEqual(fetch.last().body.articles, [{ libelle: 'x' }]);
});

test('invalid Idempotency-Key is rejected locally', async () => {
  await assert.rejects(client().createRequest({ orderReference: 'C', amount: 1, duration: 1, items: [{ label: 'x' }], returnUrl: 'https://b.example' }, { idempotencyKey: 'short' }), ConfigurationError);
  assert.equal(fetch.calls.length, 0);
});

test('getRequest', async () => {
  fetch.json(200, fixture('api/request-get.response.json'));
  const r = await client().getRequest(ID);
  assert.equal(fetch.last().init.method, 'GET');
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes/${ID}`);
  assert.equal(fetch.last().rawBody, undefined);
  assert.equal(r.status, 'livraison_autorisee');
  assert.equal(canDeliver(r), true);
  assert.equal(r.delivery.authorizedAt, '2027-01-01T15:47:52+00:00');
  assert.equal(r.disbursement.creditedAmount, 264600);
  assert.equal(r.disbursement.commission, 5400);
  assert.equal(r.consent.channel, 'application');
  assert.equal(r.decision.mode, 'automatique');
  assert.equal(r.credit.number, 'CR-2027-000001');
  assert.equal(r.credit.schedule[0].remainingDue, null);
  assert.equal(r.links, null);
  assert.equal(shopState(r), ShopOrderState.PaidReadyToShip);
  assert.equal(canReturn(r), true);
  assert.equal(isFinal(r), false);
});

test('request id is encoded in the path', async () => {
  fetch.json(404, fixture('errors/not-found.json').body);
  await assert.rejects(client().getRequest('../tableau-de-bord'), NotFoundError);
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes/..%2Ftableau-de-bord`);
});

test('listRequests with filters', async () => {
  fetch.json(200, fixture('api/requests-list.response.json'));
  const page = await client().listRequests({ status: RequestStatus.DeliveryAuthorized, orderReference: 'CMD-2026-001542', from: '2026-12-01', to: '2026-12-31', page: 1, perPage: 20 });
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes?statut=livraison_autorisee&reference_commande=CMD-2026-001542&du=2026-12-01&au=2026-12-31&page=1&par_page=20`);
  assert.equal(page.total, 1);
  assert.equal(page.perPage, 20);
  assert.equal(page.hasNextPage, false);
  assert.equal(page.items[0].id, ID);
});

test('iterateRequests follows the pages', async () => {
  fetch.json(200, fixture('api/requests-list-page1.response.json')).json(200, fixture('api/requests-list-page2.response.json'));
  const ids = [];
  for await (const r of client().iterateRequests({ perPage: 2 })) ids.push(r.id);
  assert.deepEqual(ids, ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']);
  assert.equal(fetch.calls.length, 2);
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes?page=2&par_page=2`);
});

test('cancelRequest', async () => {
  fetch.json(200, fixture('api/request-cancel.response.json'));
  const r = await client().cancelRequest(ID, { reason: 'Commande annulée par le client' }, { idempotencyKey: 'annul-cmd-1542-1' });
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes/${ID}/annulation`);
  assert.equal(fetch.last().headers['idempotency-key'], 'annul-cmd-1542-1');
  assert.deepEqual(fetch.last().body, fixture('api/request-cancel.request.json'));
  assert.equal(r.status, 'annulee');
  assert.equal(isFinal(r), true);
  assert.equal(r.cancellation.reason, 'Commande annulée par le client');
});

test('cancelRequest without reason sends {} and a generated key', async () => {
  fetch.json(200, fixture('api/request-cancel.response.json'));
  await client().cancelRequest(ID);
  assert.equal(fetch.last().rawBody, '{}');
  assert.ok(isValidIdempotencyKey(fetch.last().headers['idempotency-key']));
});

test('createReturn partial', async () => {
  fetch.json(201, fixture('api/request-return.response.json'));
  const result = await client().createReturn(ID, { amount: 100000, reason: 'Article retourné par le client' }, { idempotencyKey: 'retour-1542-01' });
  assert.equal(fetch.last().url, `${BASE}/commerce/demandes/${ID}/retour`);
  assert.deepEqual(fetch.last().body, fixture('api/request-return.request.json'));
  assert.equal(result.idempotencyKey, 'retour-1542-01');
  assert.equal(result.replayed, false);
  assert.equal(result.request.status, 'retour_partiel');
  assert.equal(result.request.returnedAmount, 100000);
  assert.equal(result.return.type, 'partiel');
  assert.equal(result.return.status, 'effectue');
  assert.equal(result.return.merchantDebit, 100000);
  assert.equal(shopState(result.request), ShopOrderState.PartiallyRefunded);
});

test('createReturn full, replayed', async () => {
  fetch.json(200, fixture('api/request-return.response.json'), { 'Idempotent-Replay': 'true' });
  const result = await client().createReturn(ID, { reason: 'Commande retournée' });
  assert.deepEqual(fetch.last().body, { motif: 'Commande retournée' });
  assert.equal(result.replayed, true);
});

test('getDashboard', async () => {
  fetch.json(200, fixture('api/dashboard.response.json'));
  const d = await client().getDashboard({ from: '2026-12-03', to: '2027-01-01' });
  assert.equal(fetch.last().url, `${BASE}/commerce/tableau-de-bord?du=2026-12-03&au=2027-01-01`);
  assert.equal(d.from, '2026-12-03');
  assert.equal(d.totalRequests, 1);
  assert.equal(d.requestsByStatus.retour_partiel, 1);
  assert.equal(Object.keys(d.requestsByStatus).length, 18);
  assert.equal(d.acceptanceRate, 100);
  assert.equal(d.lateRate, null);
  assert.equal(d.activeCredits, null);
  assert.equal(d.netCredited, 264600);
  assert.equal(d.creditsDisbursed, 1);
  assert.equal(d.returnsCount, 1);
});

test('getDashboard without period sends no query', async () => {
  fetch.json(200, fixture('api/dashboard.response.json'));
  await client().getDashboard();
  assert.equal(fetch.last().url, `${BASE}/commerce/tableau-de-bord`);
});

test('listSettlements and iterateSettlements', async () => {
  fetch.json(200, fixture('api/settlements.response.json'));
  const page = await client().listSettlements({ from: '2026-12-03', to: '2027-01-01' });
  assert.equal(fetch.last().url, `${BASE}/commerce/reglements?du=2026-12-03&au=2027-01-01`);
  assert.equal(page.items[0].requestId, ID);
  assert.equal(page.items[0].totalCredited, 294600);
  assert.equal(page.items[0].downPaymentCredited, 30000);
  assert.equal(page.items[0].returns[0].debit, 100000);

  fetch.json(200, fixture('api/settlements.response.json'));
  const all = [];
  for await (const s of client().iterateSettlements({ from: '2026-12-31', to: '2026-12-31' })) all.push(s);
  assert.equal(all.length, 1);
  assert.equal(fetch.last().url, `${BASE}/commerce/reglements?du=2026-12-31&au=2026-12-31&page=1&par_page=100`);
});

test('getCharter', async () => {
  fetch.json(200, fixture('api/charter.response.json'));
  const c = await client().getCharter();
  assert.equal(fetch.last().url, `${BASE}/institution/charte`);
  assert.equal(c.tradeName, 'MEC Horizon');
  assert.equal(c.primaryColor, '#9C4231');
  assert.equal(c.logoUrl, null);
});

test('retries 5xx with exponential backoff and the same Idempotency-Key', async () => {
  fetch.json(500, fixture('errors/internal.json').body).json(503, { success: false, data: null, error: { code: 'ERREUR_INTERNE', message: 'x' } }).json(201, fixture('api/request-create.response.json'));
  const result = await client().createRequest({ orderReference: 'C-1', amount: 300000, duration: 6, items: [{ label: 'x' }], returnUrl: 'https://b.example/r' });
  assert.equal(fetch.calls.length, 3);
  assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(new Set(fetch.calls.map((c) => c.headers['idempotency-key'])).size, 1);
  assert.equal(result.idempotencyKey, fetch.calls[0].headers['idempotency-key']);
});

test('5xx after the retries is thrown', async () => {
  fetch.json(500, fixture('errors/internal.json').body).json(500, fixture('errors/internal.json').body);
  await assert.rejects(client({ maxRetries: 1 }).getRequest(ID), ServerError);
});

test('429 TROP_DE_REQUETES waits Retry-After', async () => {
  const f = fixture('errors/rate-limit.json');
  fetch.json(429, f.body, f.headers).json(200, fixture('api/request-get.response.json'));
  await client().getRequest(ID);
  assert.deepEqual(sleeps, [12000]);
});

test('Retry-After beyond maxRetryAfter is thrown', async () => {
  fetch.json(429, fixture('errors/rate-limit.json').body, { 'Retry-After': '3600' });
  await assert.rejects(client().getRequest(ID), (e) => e instanceof RateLimitError && e.retryAfter === 3600);
  assert.deepEqual(sleeps, []);
});

test('ACCES_BLOQUE is never retried', async () => {
  fetch.json(429, { success: false, data: null, error: { code: 'ACCES_BLOQUE', message: 'x', details: { reessayer_dans: 900 } } }, { 'Retry-After': '900' });
  await assert.rejects(client().getOffers({ amount: 1000 }), (e) => e instanceof AccessBlockedError && e.httpStatus === 429 && e.retryAfter === 900);
  assert.equal(fetch.calls.length, 1);
});

test('4xx are not retried', async () => {
  fetch.json(422, fixture('errors/validation.json').body);
  await assert.rejects(client().getOffers({ amount: 0 }), ValidationError);
  assert.equal(fetch.calls.length, 1);
});

test('network errors are retried then wrapped with the idempotency key', async () => {
  fetch.networkError().networkError().networkError();
  await assert.rejects(
    client().createRequest({ orderReference: 'C-1', amount: 1000, duration: 6, items: [{ label: 'x' }], returnUrl: 'https://b.example/r' }, { idempotencyKey: 'cmd-1-attempt-1' }),
    (e) => e instanceof TransportError && e.idempotencyKey === 'cmd-1-attempt-1' && e.kind === 'transport',
  );
  assert.equal(fetch.calls.length, 3);
  assert.deepEqual(sleeps, [1000, 2000]);
});

test('network error then success', async () => {
  fetch.networkError().json(200, fixture('api/request-get.response.json'));
  assert.equal((await client().getRequest(ID)).id, ID);
});

test('non-JSON responses', async () => {
  fetch.raw(200, '<html>proxy</html>');
  await assert.rejects(client().getCharter(), UnexpectedResponseError);
  fetch.raw(502, 'Bad gateway').raw(502, 'Bad gateway').raw(502, 'Bad gateway');
  await assert.rejects(client().getCharter(), (e) => e instanceof ServerError && e.code === 'HTTP_502');
});

test('logs contain no secrets nor bodies', async () => {
  fetch.json(201, fixture('api/request-create.response.json'));
  await client().createRequest({ orderReference: 'CMD-2026-001542', amount: 300000, duration: 6, items: [{ label: 'x' }], returnUrl: 'https://b.example/r', customer: { phone: '+22900000000', email: 'ama.koffi@example.com' } });
  fetch.json(409, fixture('errors/business-rule-cancel.json').body);
  await assert.rejects(client().cancelRequest(ID), BusinessRuleError);
  const dump = JSON.stringify(logs);
  for (const secret of ['test-key', '22900000000', 'jeton', 'example.com']) assert.ok(!dump.includes(secret), secret);
  assert.equal(logs[0].path, '/commerce/demandes');
  assert.equal(logs[0].status, 201);
  assert.equal(logs[1].errorCode, 'REGLE_METIER');
  assert.equal(logs[1].motif, 'annulation_impossible');
});

test('configuration validation', () => {
  assert.throws(() => new CreditCommerceClient({ baseUrl: 'http://sig.imf.example/api/externe/v1', apiKey: 'k', fetch }), ConfigurationError);
  assert.equal(new CreditCommerceClient({ baseUrl: 'http://localhost:8000/api/externe/v1/', apiKey: 'k', allowInsecureHttp: true, fetch }).baseUrl, 'http://localhost:8000/api/externe/v1');
  assert.throws(() => new CreditCommerceClient({ baseUrl: BASE, apiKey: '', fetch }), ConfigurationError);
  assert.throws(() => new CreditCommerceClient({ baseUrl: BASE, apiKey: 'k', language: 'pt', fetch }), ConfigurationError);
  const c = new CreditCommerceClient({ baseUrl: BASE, apiKey: '12|abcdefghijklmnopqrstuvwxyz0123456789WXYZ', fetch });
  assert.ok(!JSON.stringify(c).includes('abcdefghij'));
  assert.equal(c.toJSON().apiKey, '…WXYZ');
});

/** Simulates a real browser: window and document exist, and there is no Node `process`. */
function asBrowser(fn) {
  const processDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'process');
  globalThis.window = {};
  globalThis.document = {};
  Object.defineProperty(globalThis, 'process', { value: undefined, configurable: true, writable: true });
  try {
    fn();
  } finally {
    Object.defineProperty(globalThis, 'process', processDescriptor);
    delete globalThis.window;
    delete globalThis.document;
  }
}

test('refuses to run in a real browser with an API key', () => {
  let error;
  asBrowser(() => { try { new CreditCommerceClient({ baseUrl: BASE, apiKey: 'k', fetch }); } catch (e) { error = e; } });
  assert.ok(error instanceof ConfigurationError && /browser/.test(error.message), String(error));
});

test('allowBrowser: true disables the browser check (dangerous, documented)', () => {
  let client;
  asBrowser(() => { client = new CreditCommerceClient({ baseUrl: BASE, apiKey: 'k', fetch, allowBrowser: true }); });
  assert.equal(client.baseUrl, BASE);
});

test('a DOM shim on Node (jsdom, happy-dom) is not a browser', () => {
  globalThis.window = {};
  globalThis.document = {};
  try {
    assert.equal(typeof process.versions.node, 'string');
    assert.equal(new CreditCommerceClient({ baseUrl: BASE, apiKey: 'k', fetch }).baseUrl, BASE);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('fromDirectoryEntry', () => {
  assert.equal(CreditCommerceClient.fromDirectoryEntry({ name: 'IMF Exemple', externalApiUrl: BASE }, 'k', { fetch }).baseUrl, BASE);
  assert.throws(() => CreditCommerceClient.fromDirectoryEntry({ name: 'Old', externalApiUrl: null }, 'k'), ConfigurationError);
});
