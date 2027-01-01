# @stan-financial/credit-commerce (Node.js)

SDK **serveur** Node.js (TypeScript, ESM + CommonJS) de l'**API externe du crédit achat en ligne** (module
CreditCommerce) du SIG « Stan » : offres, demandes, annulations, retours, tableau de bord, règlements, vérification des
**webhooks** et de l'**annuaire signé** des IMF. Mêmes concepts et mêmes noms que le SDK PHP
`stan-financial/credit-commerce`.

> [English version](README.en.md) · Référence : `docs/api_externe.md` du SIG (API `v1`, SIG 2.8.0).

- Node **>= 18.17**, **aucune dépendance** d'exécution : `fetch` natif, `node:crypto` (HMAC, Ed25519 par
  `crypto.verify`).
- Utilisable dans Express, Next.js (gestionnaires de route, `runtime = 'nodejs'`), NestJS, applications Shopify.
- **Serveur uniquement** : le client refuse de s'exécuter dans un navigateur quand une clé est fournie. La clé
  d'application ne doit **jamais** atteindre un navigateur ; côté navigateur, utilisez
  `@stan-financial/credit-commerce-widget`, qui appelle **votre** serveur.

## Installation

```bash
npm install @stan-financial/credit-commerce
```

## Démarrage rapide

```ts
import { CreditCommerceClient, canDeliver, matchesOrder } from '@stan-financial/credit-commerce';

const client = new CreditCommerceClient({
  baseUrl: 'https://sig.imf.example/api/externe/v1', // une adresse PAR IMF (annuaire : api_externe)
  apiKey: process.env.STAN_CC_API_KEY!,              // X-Api-Key remise par l'IMF
  language: 'fr',
});

const offers = await client.getOffers({ amount: 300000 });   // aucune donnée du client
// offers.offers[0].teg === 12.84, totalCost, totalDue, schedule… ; offers.raw = données de l'API inchangées

const { request, idempotencyKey, replayed } = await client.createRequest({
  orderReference: 'CMD-2026-001542',
  amount: 300000,
  duration: 6,
  product: 'ACHAT-EN-LIGNE',
  items: [{ label: 'Réfrigérateur 200 L', quantity: 1, unitPrice: 300000, reference: 'SKU-REF-200' }],
  returnUrl: 'https://boutique.example/commande/1542/retour',
});
// À enregistrer immédiatement sur la commande : request.id, idempotencyKey, request.expiresAt.
// request.links.page / request.links.app : jeton secret, à ne jamais journaliser.

const fresh = await client.getRequest(request.id);           // après url_retour : toujours relire
if (matchesOrder(fresh, 'CMD-2026-001542', 300000) && canDeliver(fresh)) { /* expédier */ }
```

## API publique

| Méthode | Point d'accès |
|---|---|
| `getOffers({amount, product?, duration?})` → `OffersResult` | `POST /commerce/offres` |
| `createRequest({orderReference, amount, duration, items, returnUrl, product?, channels?, customer?}, {idempotencyKey?})` → `{request, idempotencyKey, replayed}` | `POST /commerce/demandes` |
| `getRequest(id)` → `CreditRequest` | `GET /commerce/demandes/{id}` |
| `listRequests({status?, orderReference?, from?, to?, page?, perPage?})` → `Page<CreditRequest>` ; `iterateRequests(filters)` (itérateur asynchrone, toutes les pages) | `GET /commerce/demandes` |
| `cancelRequest(id, {reason?}, {idempotencyKey?})` → `CreditRequest` | `POST /commerce/demandes/{id}/annulation` |
| `createReturn(id, {reason, amount?}, {idempotencyKey?})` → `{request, return, idempotencyKey, replayed}` | `POST /commerce/demandes/{id}/retour` |
| `getDashboard({from?, to?})` → `Dashboard` | `GET /commerce/tableau-de-bord` |
| `listSettlements({from?, to?, page?, perPage?})` / `iterateSettlements(...)` | `GET /commerce/reglements` |
| `getCharter()` → `Charter` | `GET /institution/charte` |

Noms anglais, objet d'origine dans `raw` : table de correspondance dans
[`spec/README.md`](../spec/README.md#correspondance-des-champs--field-mapping).

**Options** : `baseUrl` (https obligatoire ; `allowInsecureHttp` en test local), `apiKey`, `timeoutMs` (15 000),
`maxRetries` (2 : erreur réseau, `429 TROP_DE_REQUETES`, 500/502/503/504, attente 1 s, 2 s, 4 s…), `language`
(`fr|en|es|de|it`), `maxRetryAfter` (60 s), `userAgentSuffix`, `logger(entry)` (méthode, chemin, code HTTP, durée,
tentative, `errorCode`, `motif` : **jamais** de clé, de corps, de lien de consentement ni de donnée du client),
`fetch` (personnalisé). User-Agent : `stan-credit-commerce-js/0.1.0`. Pas d'option bac à sable : fiez-vous à
`sandbox` (`bac_a_sable`) dans les réponses.

**Idempotence** : `createRequest`, `cancelRequest`, `createReturn` envoient une `Idempotency-Key` (UUID v4 générée ou
la vôtre, vérifiée localement : 8 à 100 caractères `A-Z a-z 0-9 . _ : -`). Conservez-la ; après `TransportError`
(qui porte `idempotencyKey`), rejouez la même requête avec la même clé. Nouvelle tentative de paiement = nouvelle clé.

**Erreurs** : toutes héritent de `CreditCommerceError` et ont un `kind` identique au SDK PHP. `ApiError` : `code`
(stable), `message` (traduit), `details`, `httpStatus`, `retryAfter`, `requestId`, `retryable`. Classes :
`ValidationError` (`fieldErrors`), `BusinessRuleError` (`reason` = `details.motif`, `currentStatus` ; constantes
`BusinessRuleReason`), `IdempotencyRequiredError`, `IdempotencyConflictError`, `MerchantInactiveError`,
`AuthenticationError`, `IpNotAllowedError`, `PermissionError`, `LicenceError`, `NotFoundError`, `RateLimitError`,
`AccessBlockedError` (jamais retentée), `ServerError`, `TransportError`, `UnexpectedResponseError`,
`ConfigurationError`.

**Statuts** : `RequestStatus`, `ALL_STATUSES`, `isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`,
`isDisbursed`, `canDeliver` (**`livraison.autorisee === true`**), `statusEvent`, `shopState` / `shopStateFor`,
`PLATFORM_STATES` (WooCommerce, PrestaShop, Shopify — suggestions de la § 15.4), `matchesOrder`.

## Webhooks

La signature porte sur le **corps brut** : ne laissez aucun middleware l'analyser avant la vérification.

```ts
// Express
import express from 'express';
import { verifyWebhook, claimOnce, WebhookVerificationError } from '@stan-financial/credit-commerce';

app.post('/webhooks/stan', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = verifyWebhook(req.body /* Buffer */, req.headers, process.env.STAN_CC_WEBHOOK_SECRET!);
  } catch (e) {
    return res.sendStatus(401); // (e as WebhookVerificationError).reason
  }
  if (!(await claimOnce(event, replayStore))) return res.sendStatus(204); // doublon ou rejeu (X-Event-Id)
  res.sendStatus(204);                 // répondre vite (< 5 s)
  queue.push(event);                   // traiter en différé, de façon idempotente par statut
});

// Next.js (app/api/webhooks/stan/route.ts)
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const raw = await request.text();
  try { verifyWebhook(raw, request.headers, process.env.STAN_CC_WEBHOOK_SECRET!); }
  catch { return new Response(null, { status: 401 }); }
  return new Response(null, { status: 204 });
}
// NestJS : NestFactory.create(AppModule, { rawBody: true }) puis req.rawBody.
```

`ReplayStore.claim(eventId, ttl)` : adossez-le à un index unique en base ou à Redis `SET NX` (`InMemoryReplayStore`
pour les tests). `EventType` liste les 20 événements ; `event.request` est l'objet demande complet (événements
`demande.*`, `adhesion.*`, `retour.*`), `event.requestRef` est toujours présent.

## Annuaire des IMF

```ts
import { DirectoryClient, CreditCommerceClient } from '@stan-financial/credit-commerce';

const directory = new DirectoryClient();               // cache mémoire 24 h ; option cache: {get, set} (Redis…)
for (const imf of await directory.creditCommerceImfs()) {
  console.log(imf.name, imf.country, imf.externalApiUrl ?? '(à demander à l’IMF)');
}
const client = CreditCommerceClient.fromDirectoryEntry(imf, apiKeyFromTheImf);
```

Vérification exacte (§ 3.3 de la doc, SPEC § 15) : armure ou forme compacte, 3 segments, en-tête `fmt/alg/typ`,
Ed25519 sur `segment1.segment2` tels que reçus, clé par `kid`, contenu décodé après la signature, `valid_until`
appliqué, revérification à chaque lecture du cache. **Épinglage** : seule la clé de production `2026-01`
(`PRODUCTION_KEYS`) est acceptée par défaut ; ajoutez la suivante via `trustedKeys` quand l'éditeur l'annonce.
`allowRemoteKeys: true` télécharge `/keys` pour un `kid` inconnu (confiance TLS seule). Clés `cfg-…` toujours
refusées. `verifyDirectory(text, keys, now)` vérifie hors ligne.

## Bac à sable

Mode de la fiche marchand : `bac_a_sable: true`, canal page seulement, **code de test `123456`** sur la page sécurisée,
approbation et déblocage simulés (§ 14 de la doc).

## Développement

```bash
npm install
npm run typecheck
npm test          # construit dist/esm + dist/cjs puis node --test (jeux d'essai ../spec/fixtures)
npm pack --dry-run
```

## Licence

MIT — © Stan Financial.
