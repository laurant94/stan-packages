# Stan — online purchase credit packages

SDKs and widget to integrate the **online purchase credit** (CreditCommerce module, « buy now, pay in instalments »)
of an **IMF** running the « Stan » SIG into an online shop (WooCommerce, PrestaShop, Shopify, custom site,
marketplace).

> [Version française](README.md) · Functional reference: `docs/api_externe.md` of the SIG (API `v1`, SIG 2.8.0).

| Package | Folder | Role | Registry (not published) |
|---|---|---|---|
| PHP SDK | [`credit-commerce-php/`](credit-commerce-php/) | server, PHP >= 8.1, PSR-18, optional Laravel | Packagist `stan-financial/credit-commerce` |
| Node SDK | [`credit-commerce-js/`](credit-commerce-js/) | server, Node >= 18, TypeScript, ESM + CJS, zero dependency | npm `@stan-financial/credit-commerce` |
| Widget | [`credit-commerce-widget/`](credit-commerce-widget/) | browser, `<stan-credit-offer>` web component, **no key** | npm `@stan-financial/credit-commerce-widget` |
| Fixtures | [`spec/`](spec/) | requests, responses, errors, webhooks, directory, statuses shared by both SDKs | — |

## How the pieces fit together

```mermaid
flowchart LR
    W["Widget &lt;stan-credit-offer&gt;<br/>(customer browser, no key)"] -- "offers, create, status (JSON)" --> B["Merchant backend: 3 endpoints<br/>+ server SDK (PHP or Node)<br/>X-Api-Key, whsec_ secret"]
    B -- "HTTPS + X-Api-Key" --> A["IMF external API<br/>/api/externe/v1/commerce/*"]
    A -- "HMAC-signed webhooks" --> H["Webhook receiver<br/>(signature, X-Event-Id dedup)"]
    W -. "liens.page redirect / liens.application QR" .-> P["IMF secure page / members' app<br/>(customer consent)"]
    B -. "find IMFs (credit_commerce, api_externe)" .-> L["Licence service<br/>Ed25519-signed directory"]
```

1. The widget asks **your server** for the offers; your server calls `POST /commerce/offres` with the SDK.
2. The customer picks a duration: your server creates the **request** (`POST /commerce/demandes`, `Idempotency-Key`).
3. The customer **consents to the IMF** (secure page or app QR code), never to the shop.
4. The IMF decides, disburses and notifies your server by **webhook**; the widget polls **your** server.
5. Ship **only when `livraison.autorisee === true`**; then cancellations, returns, dashboard, settlements.

## Security rules

- **The application key stays on the server**: never in a browser, widget, mobile app or repository. The Node SDK
  refuses to run in a browser with a key; the widget knows no key.
- **Verify every webhook** (HMAC-SHA256 of the **raw** body, constant time, ± 5 min timestamp) and deduplicate on
  `X-Event-Id`; answer `401` otherwise. Never trust the `url_retour` parameters: re-read the request.
- **No personal data in logs**: the SDKs only log method, path, HTTP status, duration, `error.code` and
  `details.motif` — never the key, bodies, consent links (secret token) or `client.*`.
- The server **recomputes the amount** from its cart and only returns the status of requests of the current session.
- Directory: Ed25519 signature verified with a **pinned key**; expired directories are refused.
- Compliance refusals are always neutral (`non_eligible`): offer another payment method.

## Sandbox · development

Sandbox = merchant record mode (`bac_a_sable: true`, page channel only, **test code `123456`** on the secure page).
Build and test each package in its folder, one suite at a time (see [README.md](README.md#développement)). Release
procedure: [CONTRIBUTING.en.md](CONTRIBUTING.en.md). MIT license — © Stan Financial.

*Documentation written with the assistance of an AI: to be checked before any official use.*
