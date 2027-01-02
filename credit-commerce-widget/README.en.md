# @stan-financial/credit-commerce-widget

**Browser** widget of the « Stan » SIG online purchase credit: a `<stan-credit-offer>` web component (Shadow DOM, no
framework) showing the offers and schedule, the « Pay in instalments » button, the consent step (secure page of the
IMF or QR code for the IMF app) and following the status until the outcome.

> [Version française](README.md)

**No API key in the browser, ever.** The widget only calls **your** three endpoints; your server calls the IMF with
the server SDK (`stan-financial/credit-commerce` for PHP, `@stan-financial/credit-commerce` for Node).

## Install and use

```bash
npm install @stan-financial/credit-commerce-widget
```

```html
<script src="https://cdn.jsdelivr.net/npm/@stan-financial/credit-commerce-widget@0.1.1/dist/stan-credit-offer.iife.js" defer></script>
<stan-credit-offer amount="300000" offers-url="/api/credit/offers" create-url="/api/credit/requests"
  status-url="/api/credit/requests/{id}" imf-name="MEC Horizon" lang="en"></stan-credit-offer>
```

ESM: `import { defineCreditOffer, mountCreditOffer } from '@stan-financial/credit-commerce-widget'`.

Attributes: `amount`, `offers-url`, `create-url`, `status-url` (`{id}` replaced, otherwise `/{id}` appended), `lang`
(`fr|en|es|de|it`, added to the secure page as `langue=`), `currency` (default `FCFA`, the API returns no currency),
`product`, `duration`, `imf-name`, `page-target` (`_self|_blank`), `theme` (`light|dark`), `nonce` (CSP, see below).

Properties: `config`, `amount` (number; reads and writes the `amount` attribute, so it reloads the offers), `state`
(read-only copy). Methods: `refresh()`, `reset()`. `config`: `headers` (CSRF token — never a SIG key),
`credentials` (`same-origin` by default), `createBody`, `messages`, `polling` (`initialDelayMs` 5000, `maxDelayMs`
10000, `maxDurationMs` 20 min), `fetch`, `nonce`. `config` and `amount` may be set **before** the script is loaded
(`defer` / `async`, framework rendering first): when the element is defined they are re-applied through their setters
("upgrade property" pattern), nothing is lost.

**Language**: the element's `lang` attribute, otherwise the nearest ancestor carrying `lang`, otherwise
`<html lang>`; the region is stripped (`fr-BJ` → `fr`, `en-GB` → `en`); an unsupported language gives `fr`.

**`mountCreditOffer(target, options)`** creates a `<stan-credit-offer>` in `target` (element or CSS selector) and
returns it. Options: `amount`, `offersUrl`, `createUrl`, `statusUrl` (required), `lang`, `currency`, `product`,
`duration`, `imfName`, `pageTarget`, `theme` (→ attributes) and `headers`, `credentials`, `createBody`, `messages`,
`fetch`, `polling`, `nonce` (→ `config`).

Events (bubbling, composed): `stan:offers-loaded {count, sandbox}` (hidden when `count = 0`), `stan:offer-selected
{offer, duration, product}`, `stan:request-created {id, status, expiresAt}`, `stan:status {id, status, outcome,
deliveryAuthorized}` (fired **right after the creation** with the initial status, then on each status change),
`stan:completed {id, status, outcome}` (`success | refused | expired | cancelled | membership | timeout`),
`stan:other-method {id}`, `stan:error {stage, status}` (for `status`, only on the **first** failure of a series of
polls, not on every attempt). These are UI signals only: decide the order state on the server (webhook or
`GET /commerce/demandes/{id}`) and ship only when `livraison.autorisee === true`.

**Invalid offers response**: since 0.1.1, a `2xx` answer of `offers-url` that is not a JSON object (proxy HTML page,
login page, empty body) is an **error**: "retry" message and `stan:error {stage: 'offers', status: 200}` (0.1.0 hid the
widget silently). A JSON object without offers (`offres: []`) still hides the widget.

Displayed (consumer information, § 16.3 of the doc): purchase amount, down payment, financed amount, duration, number
and amount of instalments, annual rate, **TEG**, fees, **total cost**, **total due**, **total purchase amount**,
indicative schedule, legal notices. Consent: secure page button (`langue=` added) and/or a **locally generated QR
code** of `liens.application` (built-in dependency-free encoder), countdown to `expire_le`. Polling of **your**
server after `polling.initialDelayMs` (5 s), then × 1.25 per round up to `polling.maxDelayMs` (10 s); stops on a final
status or after `polling.maxDurationMs` (20 min). On errors the delay is **derived from `initialDelayMs`**: × 2, × 4,
× 8… capped at 30 s (10, 20, 30 s with the defaults).

Theming with CSS custom properties (`--stan-primary`, `--stan-on-primary`, `--stan-bg`, `--stan-surface`, `--stan-fg`,
`--stan-muted`, `--stan-border`, `--stan-danger`, `--stan-success`, `--stan-warning`, `--stan-focus`, `--stan-radius`,
`--stan-font`, `--stan-max-width`) and `::part(card|title|button)`. Accessible: native controls, fieldset/legend,
table headers, `aria-live` status, focus management, labelled QR image, reduced motion, responsive.

### Content Security Policy (CSP)

The widget works under a strict CSP **without `'unsafe-inline'`**:

- Recent browsers (Chrome/Edge 73+, Firefox 101+, Safari 16.4+): the stylesheet is a shared **constructable
  stylesheet** (`adoptedStyleSheets`), not subject to `style-src`; no `<style>` element is created. A sufficient policy:
  `script-src 'self'; style-src 'self'; connect-src 'self'`.
- Older browsers: fallback to **one** `<style>` element in the shadow root. Allow it
  - with a **nonce**: `nonce="…"` attribute on the element (or the `nonce` option of `config` / `mountCreditOffer`,
    which wins), the same as in `style-src 'nonce-…'`; the nonce is read when the style is first built;
  - or with its **hash**: `style-src 'sha256-…'` with the value written by the build to `dist/csp-style-hash.txt` (it
    changes whenever a release changes the styles: update it with the package; `STYLES` is also exported to compute it).
- No `style` attribute, inline event handler or `eval` is used. With the IIFE from a CDN, add its origin to
  `script-src`; `connect-src` must allow your three endpoints.

Size budget: **18 KiB gzip** for the full IIFE (element, 5 languages, QR encoder); current **≈ 16.3 KiB gzip**
(44.9 KiB minified). The build fails above the budget.

## Reference backend

| Endpoint | Body | Response |
|---|---|---|
| `POST offers-url` | `{amount, product?}` | data of `POST /commerce/offres` (SDK: `offers.raw`) |
| `POST create-url` | `{amount, duration, product, ...createBody}` | `{id, statut, expire_le, liens: {page, application}}` |
| `GET status-url` | — | `{id, statut, livraison: {autorisee}}` |

Recompute the amount from the server-side cart, bind the request to the order and the session, and only return the
status of a request of the current session. Full Express and PHP examples: [README.md](README.md#serveur-de-référence-les-trois-points-daccès).

## Demo and development

`npm test` (vitest + happy-dom; QR codes verified by decoding them with jsQR), `npm run build`, `npm run screenshot`
(`demo/index.html` with a mocked backend — no real API, no key).

## License

MIT — © Stan Financial.
