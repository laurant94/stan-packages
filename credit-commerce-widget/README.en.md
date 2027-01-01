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
<script src="https://cdn.jsdelivr.net/npm/@stan-financial/credit-commerce-widget@0.1.0/dist/stan-credit-offer.iife.js" defer></script>
<stan-credit-offer amount="300000" offers-url="/api/credit/offers" create-url="/api/credit/requests"
  status-url="/api/credit/requests/{id}" imf-name="MEC Horizon" lang="en"></stan-credit-offer>
```

ESM: `import { defineCreditOffer, mountCreditOffer } from '@stan-financial/credit-commerce-widget'`.

Attributes: `amount`, `offers-url`, `create-url`, `status-url` (`{id}` replaced), `lang` (`fr|en|es|de|it`),
`currency` (default `FCFA`, the API returns no currency), `product`, `duration`, `imf-name`, `page-target`, `theme`
(`light|dark`). `config`: `headers` (CSRF token — never a SIG key), `credentials`, `createBody`, `messages`, `polling`,
`fetch`.

Events (bubbling, composed): `stan:offers-loaded {count, sandbox}` (hidden when `count = 0`), `stan:offer-selected
{offer, duration, product}`, `stan:request-created {id, status, expiresAt}`, `stan:status {id, status, outcome,
deliveryAuthorized}`, `stan:completed {id, status, outcome}` (`success | refused | expired | cancelled | membership |
timeout`), `stan:other-method {id}`, `stan:error {stage, status}`. These are UI signals only: decide the order state
on the server (webhook or `GET /commerce/demandes/{id}`) and ship only when `livraison.autorisee === true`.

Displayed (consumer information, § 16.3 of the doc): purchase amount, down payment, financed amount, duration, number
and amount of instalments, annual rate, **TEG**, fees, **total cost**, **total due**, **total purchase amount**,
indicative schedule, legal notices. Consent: secure page button (`langue=` added) and/or a **locally generated QR
code** of `liens.application` (built-in dependency-free encoder), countdown to `expire_le`. Polling of **your**
server every 5–10 s (errors: 10, 20, 30 s), stops on a final status or after 20 min.

Theming with CSS custom properties (`--stan-primary`, `--stan-on-primary`, `--stan-bg`, `--stan-surface`, `--stan-fg`,
`--stan-muted`, `--stan-border`, `--stan-danger`, `--stan-success`, `--stan-warning`, `--stan-focus`, `--stan-radius`,
`--stan-font`, `--stan-max-width`) and `::part(card|title|button)`. Accessible: native controls, fieldset/legend,
table headers, `aria-live` status, focus management, labelled QR image, reduced motion, responsive.

Size budget: **18 KiB gzip** for the full IIFE (element, 5 languages, QR encoder); current **≈ 16.0 KiB gzip**
(43.8 KiB minified). The build fails above the budget.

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
