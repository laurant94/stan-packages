# @stan-financial/credit-commerce (Node.js)

**Server-side** Node.js SDK (TypeScript, ESM + CommonJS) of the **online purchase credit external API**
(CreditCommerce module) of the « Stan » SIG: offers, requests, cancellations, returns, dashboard, settlements,
verification of **webhooks** and of the **signed IMF directory**. Same concepts and names as the PHP SDK.

> [Version française](README.md) · Reference: `docs/api_externe.md` of the SIG (API `v1`, SIG 2.8.0).

- Node **>= 18.17**, **zero runtime dependency**: native `fetch`, `node:crypto` (HMAC, Ed25519 via `crypto.verify`).
- Works in Express, Next.js route handlers (`runtime = 'nodejs'`), NestJS, Shopify apps.
- **Server only**: the client refuses to run in a **real browser** when an API key is given (`window` and `document`
  present **and** no Node runtime). Never send the key to a browser; use `@stan-financial/credit-commerce-widget`
  there, calling **your** server.

## Installation

```bash
npm install @stan-financial/credit-commerce
```

## Quick start

```ts
import { CreditCommerceClient, canDeliver, matchesOrder } from '@stan-financial/credit-commerce';

const client = new CreditCommerceClient({ baseUrl: 'https://sig.imf.example/api/externe/v1', apiKey: process.env.STAN_CC_API_KEY!, language: 'en' });
const offers = await client.getOffers({ amount: 300000 });
const { request, idempotencyKey } = await client.createRequest({
  orderReference: 'CMD-2026-001542', amount: 300000, duration: 6, product: 'ACHAT-EN-LIGNE',
  items: [{ label: 'Réfrigérateur 200 L', quantity: 1, unitPrice: 300000 }],
  returnUrl: 'https://boutique.example/commande/1542/retour',
});
// Store request.id, idempotencyKey and request.expiresAt on the order. request.links carry a secret token.
const fresh = await client.getRequest(request.id);  // always re-read after url_retour
if (matchesOrder(fresh, 'CMD-2026-001542', 300000) && canDeliver(fresh)) { /* ship */ }
```

## Public API

`getOffers`, `createRequest` (auto `Idempotency-Key`, returns `replayed`), `getRequest`, `listRequests` /
`iterateRequests`, `cancelRequest`, `createReturn` (full or partial), `getDashboard`, `listSettlements` /
`iterateSettlements`, `getCharter` — see the table in [README.md](README.md#api-publique) and the field mapping in
[`spec/README.md`](https://github.com/laurant94/stan-packages/blob/main/spec/README.md#correspondance-des-champs--field-mapping).

`getDashboard`: last 30 days by default; **367 days at most** — beyond a 366-day gap between `from` (`du`) and `to`
(`au`), the API pulls `du` back to `au` − 365 days. Read the period actually used in `dashboard.from` / `dashboard.to`.

### Client options

| Option | Default | Role |
|---|---|---|
| `baseUrl` | — | base address of the IMF external API (`https://` required) |
| `apiKey` | — | application key (`X-Api-Key`); never printed (`toJSON()` masks it) |
| `timeoutMs` | `15000` | timeout per attempt |
| `maxRetries` | `2` | retries: network errors, `429 TROP_DE_REQUETES`, 500/502/503/504 |
| `retryBaseDelayMs` | `1000` | base of the delay between attempts (see below) |
| `maxRetryAfter` | `60` s | a longer `Retry-After` is not waited for: the error is thrown |
| `language` | — | `Accept-Language`: `fr`, `en`, `es`, `de`, `it` (translated error messages) |
| `userAgentSuffix` | — | appended after `stan-credit-commerce-js/0.1.1`, e.g. `my-plugin/1.2` |
| `allowInsecureHttp` | `false` | accepts an `http://` address — **local tests only** |
| `allowBrowser` | `false` | **dangerous**: disables the browser refusal (see below) |
| `logger(entry)` | — | method, path, status, duration, attempt, `errorCode`, `motif`: **never** the key, bodies, consent links or customer data |
| `fetch` | `globalThis.fetch` | custom `fetch` (tests, proxies) |

**Delay between attempts**: attempt n → `retryBaseDelayMs` × 2^(n−1), capped at 8 × the base: × 1, × 2, × 4, × 8,
× 8… (1 s, 2 s, 4 s, 8 s with the default base; with `maxRetries: 2`: 1 s then 2 s). On `429 TROP_DE_REQUETES` the
delay is the `Retry-After` (1 s when absent), up to `maxRetryAfter`. `ACCES_BLOQUE` and the other 4xx are never
retried.

**Browser refusal**: the constructor throws `ConfigurationError` when `window` and `document` exist and
`process.versions.node` does not (a real browser). Test environments running on Node (jsdom, happy-dom, Vitest, Jest)
are therefore **not** blocked. `allowBrowser: true` removes the check: keep it for an exotic test runner without Node;
never ship a browser bundle containing a key.

No sandbox flag: rely on `sandbox` (`bac_a_sable`) in responses.

### Idempotency

Create, cancel and return send an `Idempotency-Key` (generated UUID v4 or yours, validated locally). Keep it; after a
`TransportError` (which carries `idempotencyKey`), replay the same request with the same key (`replayed === true`).
A new payment attempt = a new key. `cancelRequest`: the key is **required but not stored** by the server; cancelling
is idempotent by nature (a request already `annulee` answers `200` with its state).

### Errors

`CreditCommerceError` base with a `kind` identical to the PHP SDK.

| Class | `kind` | Details |
|---|---|---|
| `ApiError` (base of API errors) | per subclass | `code` (stable), `message` (translated), `details`, `httpStatus`, `retryAfter`, `requestId`, `retryable` |
| `ValidationError` | `validation` | `fieldErrors` |
| `BusinessRuleError` | `business_rule` | `reason` = `details.motif`, `currentStatus`; `BusinessRuleReason` constants |
| `IdempotencyRequiredError` / `IdempotencyConflictError` | `idempotency_required` / `idempotency_conflict` | |
| `MerchantInactiveError` | `merchant_inactive` | |
| `AuthenticationError`, `IpNotAllowedError`, `PermissionError`, `LicenceError` | `authentication`, `ip_not_allowed`, `permission`, `licence` | |
| `NotFoundError`, `RateLimitError`, `AccessBlockedError` | `not_found`, `rate_limit`, `access_blocked` | `AccessBlockedError`: never retried |
| `ServerError` | `server` | 5xx |
| `TransportError` | `transport` | no response; carries `idempotencyKey` |
| `UnexpectedResponseError` | `unexpected_response` | response outside the JSON envelope |
| `ConfigurationError` | `configuration` | usage error detected locally |
| `WebhookVerificationError` | `webhook_verification` | `reason`: `missing_header`, `invalid_timestamp`, `timestamp_out_of_tolerance`, `signature_mismatch`, `invalid_payload`, `event_id_mismatch` → answer `401` |
| `DirectoryError` | `directory` | `reason`: `FORMAT_INVALIDE`, `FMT_INCONNU`, `ALG_NON_SUPPORTE`, `TYPE_INATTENDU`, `KID_INCONNU`, `KID_REVOQUE`, `SIGNATURE_INVALIDE`, `CONTENU_INVALIDE`, `ANNUAIRE_PERIME`, `HTTP` |

Statuses: `RequestStatus`, `isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`, `isDisbursed`,
`canDeliver` (**`livraison.autorisee === true`, never the status**), `shopState`, `PLATFORM_STATES`, `matchesOrder`.

## Webhooks (raw body!)

```ts
import express from 'express';
import { claimOnce, verifyWebhook, type ReplayStore } from '@stan-financial/credit-commerce';

// Current secret, then the previous one during a rotation (empty entries are ignored)
const secrets = [process.env.STAN_CC_WEBHOOK_SECRET!, process.env.STAN_CC_WEBHOOK_SECRET_PREVIOUS ?? ''];

app.post('/webhooks/stan', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try { event = verifyWebhook(req.body, req.headers, secrets); } catch { return res.sendStatus(401); }
  if (!(await claimOnce(event, replayStore))) return res.sendStatus(204); // duplicate / replay
  res.sendStatus(204); queue.push(event);
});
// Next.js: const raw = await request.text(); verifyWebhook(raw, request.headers, secrets)
// NestJS: NestFactory.create(AppModule, { rawBody: true }) then req.rawBody
```

HMAC-SHA256(secret as is, `X-Timestamp + "." + raw body`), constant-time comparison, ± 300 s tolerance, `X-Event-Id`
must match the body. **Secret rotation**: `verifyWebhook` and `verifyWebhookSignature` accept a string **or a list**
(`WebhookSecret`); the signature is accepted when any secret matches (constant-time per candidate); empty entries are
ignored, an empty list throws `ConfigurationError`.

### Replay protection: `ReplayStore`

`claimOnce(event, store, ttl?)` delegates to `store.claim(eventId, ttlSeconds)`: `true` the first time, `false` for a
duplicate or a replay (sync or `Promise`). **`claim` must be atomic**: record the id and tell whether it existed in
**one** operation, otherwise two simultaneous deliveries of the same event can both get `true`.

```ts
// Redis (node-redis v4): SET NX EX is atomic
const replayStore: ReplayStore = {
  async claim(eventId, ttlSeconds) {
    return (await redis.set(`stan_cc_event:${eventId}`, '1', { NX: true, EX: ttlSeconds })) === 'OK';
  },
};
// ioredis: (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK'
// SQL: INSERT … ON CONFLICT DO NOTHING (PostgreSQL) / INSERT IGNORE (MySQL) on a primary key → true when 1 row
```

`InMemoryReplayStore` (provided) is atomic within **one** process (tests, single server). The 0.1.0 shape
(`claim(eventId, ttl)`) is unchanged; a "read then write" implementation (`get` then `set`, two round trips) is still
accepted but **is not atomic**: it lets simultaneous duplicates through. Replace it with `SET NX` or a unique index;
in any case keep the processing idempotent by status.

Low-level: `verifyWebhookSignature(raw, timestamp, signature, secret | secrets, {tolerance?, now?})`,
`signWebhook(secret, timestamp, raw)`, `parseWebhookEvent(payload)`.

## IMF directory

```ts
import { CreditCommerceClient, DirectoryClient } from '@stan-financial/credit-commerce';

const imfs = await new DirectoryClient().creditCommerceImfs();     // 24 h in-memory cache; option cache: {get, set}
// Select ONE IMF explicitly: by "<installation>:<institution>" id (safest), or by name / acronym
const imf = imfs.find((entry) => entry.id === process.env.STAN_CC_IMF_ID); // or entry.acronym === 'MECH'
if (!imf) throw new Error('IMF not in the directory (or online purchase credit not open).');
const client = CreditCommerceClient.fromDirectoryEntry(imf, process.env.STAN_CC_API_KEY!); // ConfigurationError if api_externe is null
```

The directory (`https://licencef.qctgroup.net/api/v1/annuaire`) is verified exactly as specified (Ed25519 on the
received bytes, kid, `valid_until`), cached 24 h and re-verified on each read. Key pinning: production key `2026-01`
only by default (`PRODUCTION_KEYS`); add the next one through `trustedKeys`; `allowRemoteKeys` downloads `/keys` for an
unknown kid (TLS trust only) and refuses a kid marked revoked there (`revoked_at` set or `status: 'revoked'`) with the
`DirectoryError` reason `KID_REVOQUE`; `cfg-…` keys are refused. `verifyDirectory(text, keys, now)` verifies offline.

## Sandbox · development

Sandbox = merchant record mode (`bac_a_sable: true`, page channel only, **test code `123456`**). Development:
`npm install && npm run typecheck && npm test && npm pack --dry-run` (88 tests).

## License

MIT — © Stan Financial.
