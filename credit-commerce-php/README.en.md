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
[`spec/README.md`](https://github.com/laurant94/stan-packages/blob/main/spec/README.md#correspondance-des-champs--field-mapping)
(in the full repository: the Packagist mirror has no `spec/`).

`getDashboard(from?, to?)`: last 30 days by default; **367 days at most** — beyond a 366-day gap between `du` and `au`,
the API pulls `du` back to `au` − 365 days. Read the period actually used in `$dashboard->from` / `$dashboard->to`.

### Configuration (`ClientConfig`)

| Parameter | Default | Role |
|---|---|---|
| `baseUrl` | — | base address of the IMF external API (`https://` required, except `allowInsecureHttp` in local tests) |
| `apiKey` | — | application key (`X-Api-Key`); never displayed (`__debugInfo` masks it) |
| `timeout` | `15.0` s | timeout of the auto-created Guzzle client; pass your own PSR-18 client otherwise |
| `maxRetries` | `2` | retries on network errors, `429 TROP_DE_REQUETES`, `500/502/503/504` |
| `language` | `null` | `Accept-Language`: `fr`, `en`, `es`, `de`, `it` (translated error messages) |
| `maxRetryAfter` | `60` s | a longer `Retry-After` is not waited for: the exception is thrown |
| `retryBaseDelayMs` | `1000` ms | base of the delay between attempts (see below) |
| `allowInsecureHttp` | `false` | accepts an `http://` address — **local tests only**, never in production |
| `userAgentSuffix` | `null` | appended after `stan-credit-commerce-php/0.1.1`, e.g. `my-plugin/1.2` |

**Delay between attempts**: attempt n → `retryBaseDelayMs` × 2^(n−1), capped at 8 × the base, i.e. × 1, × 2, × 4,
× 8, × 8… (1 s, 2 s, 4 s, 8 s with the default base; with `maxRetries = 2`: 1 s then 2 s). On `429
TROP_DE_REQUETES` the delay is the `Retry-After` (1 s when absent), up to `maxRetryAfter`. `ACCES_BLOQUE` and the
other 4xx errors are never retried.

Logging: pass a PSR-3 logger; only method, path, status, duration, attempt, `error.code`, `details.motif` are logged —
**never** the key, bodies, consent links or customer data. No sandbox flag: the sandbox is a mode of the merchant
record; rely on `->sandbox` (`bac_a_sable`).

### Idempotency

- Create, cancel and return send an `Idempotency-Key` (generated UUID v4 or yours, validated locally: 8 to 100
  characters `A-Z a-z 0-9 . _ : -`).
- Store `$result->idempotencyKey`; after a network failure (`TransportException::getIdempotencyKey()`), replay the
  same request with the same key (`$result->replayed`). A new payment attempt after a refusal or expiry = a new key.
- `cancelRequest`: the key is **required but not stored** by the server (no `replayed`); cancelling is idempotent by
  nature: cancelling a request that is already `annulee` answers `200` with its state.

### Errors

Every exception implements `CreditCommerceException` and has `kind()` (same values as the Node SDK): `validation`,
`business_rule` (`getReason()` = `details.motif`), `idempotency_required`, `idempotency_conflict`, `merchant_inactive`,
`authentication`, `ip_not_allowed`, `permission`, `licence`, `not_found`, `rate_limit` (`getRetryAfter()`),
`access_blocked` (never retried automatically), `server`, `transport`, `unexpected_response`, `configuration`,
`webhook_verification` (`WebhookVerificationException::$reason`: `missing_header`, `invalid_timestamp`,
`timestamp_out_of_tolerance`, `signature_mismatch`, `invalid_payload`, `event_id_mismatch` → answer `401`) and
`directory` (`DirectoryException::$reason`: `FORMAT_INVALIDE`, `FMT_INCONNU`, `ALG_NON_SUPPORTE`, `TYPE_INATTENDU`,
`KID_INCONNU`, `KID_REVOQUE`, `SIGNATURE_INVALIDE`, `CONTENU_INVALIDE`, `ANNUAIRE_PERIME`, `HTTP`). A compliance refusal
is always the neutral `non_eligible`: offer another payment method.

In the 0.1.x series, `kind()` is declared on the interface through a PHPDoc annotation (`@method string kind()`), not a
real method: adding a method to a published interface would break a third-party class implementing it, which a patch
release must not do. It becomes an interface method in 0.2.0: **catch** this interface, do not implement it.

### Statuses

`RequestStatus` enum (`isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`, `isDisbursed`, `event`,
`shopState`), `$request->canDeliver()` (**`livraison.autorisee === true`, never the status**), `ShopOrderState` with
WooCommerce / PrestaShop / Shopify suggestions (§ 15.4 of the doc).

## Webhooks

```php
use Stan\CreditCommerce\Webhook\PdoReplayStore;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;
use Stan\CreditCommerce\Webhook\WebhookVerifier;

// Current secret, then the previous one during a rotation (empty or unset variable: ignored)
$verifier = new WebhookVerifier(
    [getenv('STAN_CC_WEBHOOK_SECRET'), getenv('STAN_CC_WEBHOOK_SECRET_PREVIOUS') ?: null],
    new PdoReplayStore($pdo),                            // ATOMIC replay protection (unique key)
);

try {
    $event = $verifier->verify(file_get_contents('php://input'), getallheaders()); // RAW body, 300 s tolerance
} catch (WebhookVerificationException $e) {
    http_response_code(401);                              // $e->reason
    exit;
}
if (! $verifier->claimOnce($event)) { http_response_code(204); exit; } // duplicate / replay (X-Event-Id)
http_response_code(204);                                   // answer within 5 s, process asynchronously
```

The static functions remain: `Webhook::verify($raw, $headers, $secret)`, `Webhook::verifyRequest($psr7, $secret)`,
`Webhook::verifySignature(...)`, `Webhook::claimOnce($event, $store)`.

- HMAC-SHA256 of `X-Timestamp + "." + raw body` with the secret as is (`whsec_…`), constant-time comparison, ± 5 min
  tolerance, `X-Event-Id` must equal the body id.
- **Secret rotation**: every `$secret` parameter accepts a string **or a list** (`['whsec_new', 'whsec_old']`); the
  signature is accepted when any secret matches (constant-time comparison for each). Empty entries are ignored; an
  empty list throws `ConfigurationException`. Remove the old secret once the IMF has finished the rotation.
- **Replay protection** (`ReplayStore::claim()`, which **must be atomic**):
  - `PdoReplayStore` — **atomic**: a single `INSERT` on a primary key (MySQL/MariaDB `INSERT IGNORE`, PostgreSQL
    `ON CONFLICT DO NOTHING`, SQLite `INSERT OR IGNORE`). Table (same SQL on the three engines; `$store->createTable()`
    or `PdoReplayStore::createTableSql()` in your migrations):

    ```sql
    CREATE TABLE IF NOT EXISTS stan_cc_webhook_events (
        event_key  CHAR(64) NOT NULL PRIMARY KEY,  -- sha256 of the X-Event-Id
        expires_at BIGINT   NOT NULL               -- Unix time
    );
    ```

    Expired rows are taken over atomically; `$store->purgeExpired()` deletes them (scheduled task).
  - `CacheReplayStore` (Laravel, below) — atomic on the `redis`, `memcached`, `database`, `dynamodb` caches
    (`Cache::add()`).
  - `Psr16ReplayStore` — **not atomic**: PSR-16 has no "add if absent", `claim()` is `has()` then `set()`; two
    simultaneous deliveries of the same event can both be processed. Only when a duplicate is harmless or with a
    single worker.
  - `InMemoryReplayStore` — one process only (tests, long-running workers).
  - Your own: Redis `SET key 1 NX EX ttl` (true when the reply is `OK`), or a table with a unique index.
- Order is not guaranteed and duplicates happen: process idempotently by status; when in doubt, re-read the request.
- Laravel: `CreditCommerce::verifyWebhook($request)` (below). PSR-7: `$verifier->verifyRequest($serverRequest)`.

## IMF directory

```php
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Directory\DirectoryClient;
use Stan\CreditCommerce\Directory\Psr16CacheStore;

$directory = new DirectoryClient(cache: new Psr16CacheStore($psr16Cache)); // 24 h TTL
$imfs = $directory->creditCommerceImfs();               // etat = actif AND modules contains credit_commerce
foreach ($imfs as $entry) {
    echo $entry->id, ' ', $entry->name, ' ', $entry->externalApiUrl ?? '(ask the IMF)', PHP_EOL;
}

// Select ONE IMF explicitly: by "<installation>:<institution>" id (safest), or by name / acronym
$imfId = 'inst-7f3a:12';                                 // id agreed with the IMF (e.g. from your configuration)
$imf = null;
foreach ($imfs as $entry) {
    if ($entry->id === $imfId) {                         // or: $entry->acronym === 'MECH', $entry->name === 'MEC Horizon'
        $imf = $entry;
        break;
    }
}
if ($imf === null) {
    throw new RuntimeException('IMF not in the directory (or online purchase credit not open).');
}
$client = CreditCommerceClient::fromDirectoryEntry($imf, $apiKeyGivenByTheImf); // ConfigurationException if api_externe is null
```

Exact verification of § 3.3 of the doc / licence SPEC § 15 (armor, 3 segments, header, Ed25519 on the received
`segment1.segment2` bytes, key by `kid`, content decoded after the signature, `valid_until` enforced, re-verified at
each cache read). **Key pinning**: only the production key `kid = 2026-01` is trusted by default (`TrustedKeys`); add
the next key when the publisher announces it. `allowRemoteKeys: true` downloads `/keys` for an unknown kid (TLS trust
only); when `/keys` marks the envelope kid revoked (`revoked_at` set or `status = revoked`), the directory is refused
with `DirectoryException::KID_REVOKED` (`KID_REVOQUE`). Configuration keys (`cfg-…`) are always refused. The directory
is a hint: the API answer is the truth.

## Laravel (optional)

Auto-discovered provider, only loaded with Laravel (`php artisan vendor:publish --tag=credit-commerce-config`).

| Variable | Config key | Default |
|---|---|---|
| `STAN_CC_BASE_URL`, `STAN_CC_API_KEY` | `base_url`, `api_key` | — |
| `STAN_CC_TIMEOUT` | `timeout` | `15` s |
| `STAN_CC_MAX_RETRIES` | `max_retries` | `2` |
| `STAN_CC_MAX_RETRY_AFTER` | `max_retry_after` | `60` s |
| `STAN_CC_RETRY_BASE_DELAY_MS` | `retry_base_delay_ms` | `1000` |
| `STAN_CC_USER_AGENT_SUFFIX` | `user_agent_suffix` | — |
| `STAN_CC_LANGUAGE` | `language` | — (no `Accept-Language`) |
| `STAN_CC_LOG_CHANNEL` | `log_channel` | default channel |
| `STAN_CC_WEBHOOK_SECRET` | `webhook_secret` | — |
| `STAN_CC_WEBHOOK_SECRET_PREVIOUS` | `previous_webhook_secret` | — (rotation: tried second) |
| `STAN_CC_WEBHOOK_TOLERANCE` | `webhook_tolerance` | `300` s |
| `STAN_CC_WEBHOOK_REPLAY_STORE` | `webhook_replay_store` | `cache` (`Cache::add`); `none` disables it |
| `STAN_CC_WEBHOOK_REPLAY_CACHE` | `webhook_replay_cache` | default cache store (e.g. `redis`) |
| `STAN_CC_WEBHOOK_REPLAY_TTL` | `webhook_replay_ttl` | `604800` s (7 days) |

An **empty** variable (`STAN_CC_LANGUAGE=`, `STAN_CC_LOG_CHANNEL=`) counts as unset: the default applies. If you
published the config in 0.1.0, publish it again (`--force`) or add the new keys.

Client: `app(CreditCommerceClient::class)` or the facade `CreditCommerce::getOffers(300000)`. Webhooks:

```php
use Illuminate\Http\Request;
use Stan\CreditCommerce\Laravel\Facades\CreditCommerce;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;

// routes/api.php (no CSRF check); in routes/web.php, exclude the route from the CSRF check
Route::post('/webhooks/stan', function (Request $request) {
    try {
        $event = CreditCommerce::verifyWebhook($request);   // webhook_secret, then previous_webhook_secret
    } catch (WebhookVerificationException) {
        return response()->noContent(401);
    }
    if (! CreditCommerce::claimWebhookOnce($event)) {       // Cache::add: atomic on redis / memcached / database
        return response()->noContent();                      // duplicate or replay
    }
    ProcessStanEvent::dispatch($event->id, $event->type, $event->data);
    return response()->noContent();
});
```

Bindings: `WebhookVerifier` (alias `stan.credit-commerce.webhooks`, also `CreditCommerce::webhooks()`) and
`ReplayStore` (`CacheReplayStore`, only when your application has not bound one: bind `ReplayStore::class` to a
`PdoReplayStore` to use your database). A multi-IMF module creates one client and one verifier per IMF.

## Sandbox, tests

- Sandbox: merchant record mode, `bac_a_sable: true`, page channel only, **test code `123456`** on the secure page,
  simulated approval and disbursement (§ 14 of the doc).
- `vendor/bin/phpunit` (108 tests, shared fixtures in `../spec/fixtures`: run them from the full repository),
  `vendor/bin/phpstan analyse` (level 8).

## License

MIT — © Stan Financial.
