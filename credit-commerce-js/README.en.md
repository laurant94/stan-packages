# @stan-financial/credit-commerce (Node.js)

**Server-side** Node.js SDK (TypeScript, ESM + CommonJS) of the **online purchase credit external API**
(CreditCommerce module) of the « Stan » SIG: offers, requests, cancellations, returns, dashboard, settlements,
verification of **webhooks** and of the **signed IMF directory**. Same concepts and names as the PHP SDK.

> [Version française](README.md) · Reference: `docs/api_externe.md` of the SIG (API `v1`, SIG 2.8.0).

- Node **>= 18.17**, **zero runtime dependency**: native `fetch`, `node:crypto` (HMAC, Ed25519 via `crypto.verify`).
- Works in Express, Next.js route handlers (`runtime = 'nodejs'`), NestJS, Shopify apps.
- **Server only**: the client refuses to run in a browser when an API key is given. Never send the key to a browser;
  use `@stan-financial/credit-commerce-widget` there, calling **your** server.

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
[`spec/README.md`](../spec/README.md#correspondance-des-champs--field-mapping).

Options: `baseUrl` (https only), `apiKey`, `timeoutMs` (15000), `maxRetries` (2; network errors, `429
TROP_DE_REQUETES`, 500/502/503/504), `language`, `maxRetryAfter` (60 s), `userAgentSuffix`, `logger` (no key, body,
consent link or customer data is ever logged), `fetch`. No sandbox flag: rely on `sandbox` in responses.

Errors: `CreditCommerceError` base with a `kind` identical to the PHP SDK; `ApiError` (`code`, `message`,
`details`, `httpStatus`, `retryAfter`, `requestId`, `retryable`) and subclasses `ValidationError`,
`BusinessRuleError` (`reason` = `details.motif`), `IdempotencyRequiredError`, `IdempotencyConflictError`,
`MerchantInactiveError`, `AuthenticationError`, `IpNotAllowedError`, `PermissionError`, `LicenceError`,
`NotFoundError`, `RateLimitError`, `AccessBlockedError` (never retried), `ServerError`; plus `TransportError`,
`UnexpectedResponseError`, `ConfigurationError`.

Statuses: `RequestStatus`, `isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`, `isDisbursed`,
`canDeliver` (**`livraison.autorisee === true`, never the status**), `shopState`, `PLATFORM_STATES`, `matchesOrder`.

## Webhooks (raw body!)

```ts
app.post('/webhooks/stan', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try { event = verifyWebhook(req.body, req.headers, process.env.STAN_CC_WEBHOOK_SECRET!); } catch { return res.sendStatus(401); }
  if (!(await claimOnce(event, replayStore))) return res.sendStatus(204); // duplicate / replay
  res.sendStatus(204); queue.push(event);
});
// Next.js: const raw = await request.text(); verifyWebhook(raw, request.headers, secret)
// NestJS: NestFactory.create(AppModule, { rawBody: true }) then req.rawBody
```

HMAC-SHA256(secret as is, `X-Timestamp + "." + raw body`), constant-time comparison, ± 300 s tolerance, `X-Event-Id`
must match the body. Back `ReplayStore.claim` with a unique index or Redis `SET NX`.

## IMF directory

`new DirectoryClient().creditCommerceImfs()` fetches `https://licencef.qctgroup.net/api/v1/annuaire`, verifies the
Ed25519 signature exactly as specified (received bytes, kid, `valid_until`), caches 24 h and re-verifies on each
read. Key pinning: production key `2026-01` only by default (`PRODUCTION_KEYS`); add the next one through
`trustedKeys`; `allowRemoteKeys` downloads `/keys` for an unknown kid (TLS trust only); `cfg-…` keys are refused.

## Sandbox · development

Sandbox = merchant record mode (`bac_a_sable: true`, page channel only, **test code `123456`**). Development:
`npm install && npm run typecheck && npm test && npm pack --dry-run`.

## License

MIT — © Stan Financial.
