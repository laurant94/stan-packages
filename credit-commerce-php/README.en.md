# stan-financial/credit-commerce (PHP)

**Server-side** PHP SDK of the **online purchase credit external API** (CreditCommerce module) of the « Stan » SIG:
offers, credit requests, cancellations, returns, dashboard, settlements, verification of **webhooks** and of the
**signed IMF directory**.

> [Version française](README.md) · API reference: `docs/api_externe.md` of the SIG (API version `v1`, SIG 2.8.0).

- PHP **>= 8.1**, framework-agnostic (PSR-18 / PSR-17 through `php-http/discovery`, Guzzle used automatically when
  installed); **optional Laravel** integration (service provider and facade).
- Ed25519 through `ext-sodium`, otherwise `paragonie/sodium_compat` (pure PHP).
- The **application key stays on your server**: never in a browser, a mobile app or a repository. In the browser use
  `@stan-financial/credit-commerce-widget`, which calls **your** server.

## Installation

```bash
composer require stan-financial/credit-commerce
composer require guzzlehttp/guzzle   # if your project has no PSR-18 client yet
```

## Quick start

```php
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Model\Customer;
use Stan\CreditCommerce\Model\Item;

$client = new CreditCommerceClient(new ClientConfig(
    baseUrl: 'https://sig.imf.example/api/externe/v1', // one address PER IMF (directory: api_externe)
    apiKey: getenv('STAN_CC_API_KEY'),                 // X-Api-Key, given by the IMF
    language: 'en',                                    // Accept-Language: fr, en, es, de, it
));

$offers = $client->getOffers(amount: 300000);          // no customer data
$result = $client->createRequest(
    orderReference: 'CMD-2026-001542', amount: 300000, duration: 6,
    items: [new Item('Réfrigérateur 200 L', 1, 300000, 'SKU-REF-200')],
    returnUrl: 'https://boutique.example/commande/1542/retour', product: 'ACHAT-EN-LIGNE',
    customer: new Customer(lastName: 'KOFFI', firstName: 'Ama', phone: '+22900000000'), // optional
);
// Store IMMEDIATELY on the order: $result->request->id, $result->idempotencyKey, $result->request->expiresAt.
// Consent links carry a secret token: never log them, send them only to the customer concerned.
$pageUrl = $result->request->links?->page;   // browser redirect
$appLink = $result->request->links?->app;    // QR code for the IMF app

// Back on url_retour: the parameters are not signed, ALWAYS re-read the request.
$request = $client->getRequest($orderCreditRequestId);
if ($request->matchesOrder($orderReference, $orderTotal) && $request->canDeliver()) { /* ship */ }
```

## Public API

| Method | Endpoint | Scope |
|---|---|---|
| `getOffers(amount, product?, duration?)` → `OffersResult` | `POST /commerce/offres` | `COMMERCE_API.OFFRES` |
| `createRequest(orderReference, amount, duration, items, returnUrl, product?, channels?, customer?, idempotencyKey?)` → `CreateRequestResult {request, idempotencyKey, replayed}` | `POST /commerce/demandes` | `COMMERCE_API.DEMANDES` |
| `getRequest(id)` → `CreditRequest` | `GET /commerce/demandes/{id}` | `COMMERCE_API.DEMANDES` |
| `listRequests(status?, orderReference?, from?, to?, page?, perPage?)` → `Page<CreditRequest>`; `iterateRequests(...)` | `GET /commerce/demandes` | `COMMERCE_API.DEMANDES` |
| `cancelRequest(id, reason?, idempotencyKey?)` → `CreditRequest` | `POST /commerce/demandes/{id}/annulation` | `COMMERCE_API.DEMANDES` |
| `createReturn(id, reason, amount?, idempotencyKey?)` → `ReturnResult {request, return, idempotencyKey, replayed}` | `POST /commerce/demandes/{id}/retour` | `COMMERCE_API.RETOURS` |
| `getDashboard(from?, to?)` → `Dashboard` | `GET /commerce/tableau-de-bord` | `COMMERCE_API.TABLEAU_DE_BORD` |
| `listSettlements(from?, to?, page?, perPage?)` / `iterateSettlements(...)` → `Page<Settlement>` | `GET /commerce/reglements` | `COMMERCE_API.TABLEAU_DE_BORD` |
| `getCharter()` → `Charter` | `GET /institution/charte` | key only |

Models expose **English names** and keep the original object in `->raw` (API names). Full mapping table:
[`spec/README.md`](../spec/README.md#correspondance-des-champs--field-mapping).

**Configuration** (`ClientConfig`): `baseUrl` (https only, `allowInsecureHttp` for local tests), `apiKey` (masked in
dumps), `timeout` (15 s, for the auto-created Guzzle client), `maxRetries` (2: network errors, `429
TROP_DE_REQUETES`, 500/502/503/504 with 1 s, 2 s, 4 s backoff), `language`, `maxRetryAfter` (60 s), `userAgentSuffix`.
Logging: pass a PSR-3 logger; only method, path, status, duration, attempt, `error.code`, `details.motif` are logged.
No sandbox flag: the sandbox is a mode of the merchant record; rely on `->sandbox` (`bac_a_sable`).

**Idempotency**: create, cancel and return send an `Idempotency-Key` (generated UUID v4 or yours, validated locally).
Store `$result->idempotencyKey`; after a network failure (`TransportException::getIdempotencyKey()`), replay the
same request with the same key (`$result->replayed`). A new payment attempt after a refusal or expiry = a new key.

**Errors**: every exception implements `CreditCommerceException` and has `kind()` (same values as the Node SDK):
`validation`, `business_rule` (`getReason()` = `details.motif`), `idempotency_required`, `idempotency_conflict`,
`merchant_inactive`, `authentication`, `ip_not_allowed`, `permission`, `licence`, `not_found`, `rate_limit`
(`getRetryAfter()`), `access_blocked` (never retried automatically), `server`, `transport`, `unexpected_response`,
`configuration`. A compliance refusal is always the neutral `non_eligible`: offer another payment method.

**Statuses**: `RequestStatus` enum (`isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`, `isDisbursed`,
`event`, `shopState`), `$request->canDeliver()` (**`livraison.autorisee === true`, never the status**),
`ShopOrderState` with WooCommerce / PrestaShop / Shopify suggestions (§ 15.4 of the doc).

## Webhooks

```php
$event = Webhook::verify(file_get_contents('php://input'), getallheaders(), getenv('STAN_CC_WEBHOOK_SECRET'));
if (! Webhook::claimOnce($event, $replayStore)) { http_response_code(204); exit; } // duplicate / replay
http_response_code(204); // answer within 5 s, process asynchronously
```

HMAC-SHA256 of `X-Timestamp + "." + raw body` with the secret as is (`whsec_…`), constant-time comparison, ± 5 min
tolerance, `X-Event-Id` must equal the body id. Laravel: `Webhook::verify($request->getContent(),
$request->headers->all(), $secret)` and exclude the route from CSRF. PSR-7: `Webhook::verifyRequest()`.
`ReplayStore::claim()` should be backed by a unique index or Redis `SET NX` (`Psr16ReplayStore`, `InMemoryReplayStore`
provided). Order is not guaranteed and duplicates happen: process idempotently by status.

## IMF directory

```php
$directory = new DirectoryClient(cache: new Psr16CacheStore($psr16Cache)); // 24 h TTL
foreach ($directory->creditCommerceImfs() as $imf) { echo $imf->name, ' ', $imf->externalApiUrl; }
```

Exact verification of § 3.3 of the doc / licence SPEC § 15 (armor, 3 segments, header, Ed25519 on the received
`segment1.segment2` bytes, key by `kid`, content decoded after the signature, `valid_until` enforced, re-verified at
each cache read). **Key pinning**: only the production key `kid = 2026-01` is trusted by default (`TrustedKeys`); add
the next key when the publisher announces it. `allowRemoteKeys: true` downloads `/keys` for an unknown kid (TLS trust
only). Configuration keys (`cfg-…`) are always refused. The directory is a hint: the API answer is the truth.

## Laravel (optional), sandbox, tests

- Laravel: auto-discovered provider, env `STAN_CC_BASE_URL`, `STAN_CC_API_KEY`, `STAN_CC_WEBHOOK_SECRET`, … and the
  `CreditCommerce` facade.
- Sandbox: merchant record mode, `bac_a_sable: true`, page channel only, **test code `123456`** on the secure page,
  simulated approval and disbursement (§ 14 of the doc).
- `vendor/bin/phpunit` (96 tests, shared fixtures in `../spec/fixtures`), `vendor/bin/phpstan analyse` (level 8).

## License

MIT — © Stan Financial.
