# @stan-financial/credit-commerce (Node.js)

SDK **serveur** Node.js (TypeScript, ESM + CommonJS) de l'**API externe du crédit achat en ligne** (module
CreditCommerce) du SIG « Stan » : offres, demandes, annulations, retours, tableau de bord, règlements, vérification des
**webhooks** et de l'**annuaire signé** des IMF. Mêmes concepts et mêmes noms que le SDK PHP
`stan-financial/credit-commerce`.

> [English version](README.en.md) · Référence : `docs/api_externe.md` du SIG (API `v1`, SIG 2.8.0).

- Node **>= 18.17**, **aucune dépendance** d'exécution : `fetch` natif, `node:crypto` (HMAC, Ed25519 par
  `crypto.verify`).
- Utilisable dans Express, Next.js (gestionnaires de route, `runtime = 'nodejs'`), NestJS, applications Shopify.
- **Serveur uniquement** : le client refuse de s'exécuter dans un **vrai navigateur** quand une clé est fournie
  (`window` et `document` présents **et** pas d'environnement Node). La clé d'application ne doit **jamais** atteindre
  un navigateur ; côté navigateur, utilisez `@stan-financial/credit-commerce-widget`, qui appelle **votre** serveur.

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
[`spec/README.md`](https://github.com/laurant94/stan-packages/blob/main/spec/README.md#correspondance-des-champs--field-mapping).

`getDashboard` : 30 derniers jours par défaut ; **367 jours au plus** — au-delà d'un écart de 366 jours entre `from`
(`du`) et `to` (`au`), l'API ramène `du` à `au` − 365 jours. Lisez la période retenue dans `dashboard.from` /
`dashboard.to`.

### Options du client

| Option | Défaut | Rôle |
|---|---|---|
| `baseUrl` | — | adresse de base de l'API externe de l'IMF (`https://` obligatoire) |
| `apiKey` | — | clé d'application (`X-Api-Key`) ; jamais affichée (`toJSON()` la masque) |
| `timeoutMs` | `15000` | délai par tentative |
| `maxRetries` | `2` | nouvelles tentatives : erreur réseau, `429 TROP_DE_REQUETES`, 500/502/503/504 |
| `retryBaseDelayMs` | `1000` | base de l'attente entre deux tentatives (voir ci-dessous) |
| `maxRetryAfter` | `60` s | un `Retry-After` plus long n'est pas attendu : l'erreur est levée |
| `language` | — | `Accept-Language` : `fr`, `en`, `es`, `de`, `it` (messages d'erreur traduits) |
| `userAgentSuffix` | — | ajouté après `stan-credit-commerce-js/0.1.1`, ex. `mon-module/1.2` |
| `allowInsecureHttp` | `false` | accepte une adresse `http://` — **tests locaux uniquement** |
| `allowBrowser` | `false` | **dangereux** : désactive le refus en navigateur (voir ci-dessous) |
| `logger(entry)` | — | méthode, chemin, code HTTP, durée, tentative, `errorCode`, `motif` : **jamais** de clé, de corps, de lien de consentement ni de donnée du client |
| `fetch` | `globalThis.fetch` | `fetch` personnalisé (tests, proxy) |

**Attente entre les tentatives** : tentative n → `retryBaseDelayMs` × 2^(n−1), plafonnée à 8 × la base : × 1, × 2,
× 4, × 8, × 8… (1 s, 2 s, 4 s, 8 s avec la base par défaut ; avec `maxRetries: 2` : 1 s puis 2 s). Sur
`429 TROP_DE_REQUETES`, l'attente est le `Retry-After` (1 s s'il est absent), dans la limite de `maxRetryAfter`.
`ACCES_BLOQUE` et les autres 4xx ne sont jamais retentés.

**Refus en navigateur** : le constructeur lève `ConfigurationError` quand `window` et `document` existent et que
`process.versions.node` est absent (vrai navigateur). Les environnements de test sur Node (jsdom, happy-dom, Vitest,
Jest) ne sont donc **pas** bloqués. `allowBrowser: true` supprime la vérification : à réserver à un exécuteur de tests
exotique sans Node ; ne livrez jamais un paquet navigateur contenant une clé.

Pas d'option bac à sable : fiez-vous à `sandbox` (`bac_a_sable`) dans les réponses.

### Idempotence

`createRequest`, `cancelRequest`, `createReturn` envoient une `Idempotency-Key` (UUID v4 générée ou la vôtre, vérifiée
localement : 8 à 100 caractères `A-Z a-z 0-9 . _ : -`). Conservez-la ; après `TransportError` (qui porte
`idempotencyKey`), rejouez la même requête avec la même clé (`replayed === true`). Nouvelle tentative de paiement =
nouvelle clé. `cancelRequest` : la clé est **exigée mais pas mémorisée** par le serveur ; l'annulation est idempotente
par nature (une demande déjà `annulee` répond `200` avec son état).

### Erreurs

Toutes héritent de `CreditCommerceError` et ont un `kind` identique au SDK PHP.

| Classe | `kind` | Détail |
|---|---|---|
| `ApiError` (base des erreurs de l'API) | selon la sous-classe | `code` (stable), `message` (traduit), `details`, `httpStatus`, `retryAfter`, `requestId`, `retryable` |
| `ValidationError` | `validation` | `fieldErrors` |
| `BusinessRuleError` | `business_rule` | `reason` = `details.motif`, `currentStatus` ; constantes `BusinessRuleReason` |
| `IdempotencyRequiredError` / `IdempotencyConflictError` | `idempotency_required` / `idempotency_conflict` | |
| `MerchantInactiveError` | `merchant_inactive` | |
| `AuthenticationError`, `IpNotAllowedError`, `PermissionError`, `LicenceError` | `authentication`, `ip_not_allowed`, `permission`, `licence` | |
| `NotFoundError`, `RateLimitError`, `AccessBlockedError` | `not_found`, `rate_limit`, `access_blocked` | `AccessBlockedError` : jamais retentée |
| `ServerError` | `server` | 5xx |
| `TransportError` | `transport` | aucune réponse ; porte `idempotencyKey` |
| `UnexpectedResponseError` | `unexpected_response` | réponse hors enveloppe JSON |
| `ConfigurationError` | `configuration` | erreur d'utilisation détectée localement |
| `WebhookVerificationError` | `webhook_verification` | `reason` : `missing_header`, `invalid_timestamp`, `timestamp_out_of_tolerance`, `signature_mismatch`, `invalid_payload`, `event_id_mismatch` → répondre `401` |
| `DirectoryError` | `directory` | `reason` : `FORMAT_INVALIDE`, `FMT_INCONNU`, `ALG_NON_SUPPORTE`, `TYPE_INATTENDU`, `KID_INCONNU`, `KID_REVOQUE`, `SIGNATURE_INVALIDE`, `CONTENU_INVALIDE`, `ANNUAIRE_PERIME`, `HTTP` |

### Statuts

`RequestStatus`, `ALL_STATUSES`, `isFinal`, `isRefused`, `isPending`, `canCancel`, `canReturn`, `isDisbursed`,
`canDeliver` (**`livraison.autorisee === true`**), `statusEvent`, `shopState` / `shopStateFor`, `PLATFORM_STATES`
(WooCommerce, PrestaShop, Shopify — suggestions de la § 15.4), `matchesOrder`.

## Webhooks

La signature porte sur le **corps brut** : ne laissez aucun middleware l'analyser avant la vérification.

```ts
// Express
import express from 'express';
import { claimOnce, verifyWebhook, WebhookVerificationError, type ReplayStore } from '@stan-financial/credit-commerce';

// Secret actuel, puis l'ancien pendant une rotation (les entrées vides sont ignorées)
const secrets = [process.env.STAN_CC_WEBHOOK_SECRET!, process.env.STAN_CC_WEBHOOK_SECRET_PREVIOUS ?? ''];

app.post('/webhooks/stan', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = verifyWebhook(req.body /* Buffer */, req.headers, secrets);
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
  try { verifyWebhook(raw, request.headers, secrets); }
  catch { return new Response(null, { status: 401 }); }
  return new Response(null, { status: 204 });
}
// NestJS : NestFactory.create(AppModule, { rawBody: true }) puis req.rawBody.
```

- **Rotation du secret** : `verifyWebhook` et `verifyWebhookSignature` acceptent une chaîne **ou une liste** de
  secrets (type `WebhookSecret`) ; la signature est acceptée si l'un d'eux correspond (comparaison en temps constant
  pour chacun). Entrées vides ignorées ; liste vide → `ConfigurationError`.
- `EventType` liste les 20 événements ; `event.request` est l'objet demande complet (événements `demande.*`,
  `adhesion.*`, `retour.*`), `event.requestRef` est toujours présent.

### Anti-rejeu : `ReplayStore`

`claimOnce(event, store, ttl?)` délègue à `store.claim(eventId, ttlSeconds)`, qui renvoie `true` la première fois,
`false` pour un doublon ou un rejeu (synchrone ou `Promise`). **`claim` doit être atomique** : enregistrer l'identifiant
et dire s'il existait déjà **en une seule opération**, sinon deux livraisons simultanées du même événement peuvent
toutes deux obtenir `true`.

```ts
// Redis (node-redis v4) : SET NX EX est atomique
const replayStore: ReplayStore = {
  async claim(eventId, ttlSeconds) {
    return (await redis.set(`stan_cc_event:${eventId}`, '1', { NX: true, EX: ttlSeconds })) === 'OK';
  },
};
// ioredis : (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK'
// SQL : INSERT … ON CONFLICT DO NOTHING (PostgreSQL) / INSERT IGNORE (MySQL) sur une clé primaire → true si 1 ligne
```

`InMemoryReplayStore` (fourni) est atomique dans **un seul** processus (tests, serveur unique). La forme de 0.1.0
(`claim(eventId, ttl)`) est inchangée ; une implémentation « lire puis écrire » (`get` puis `set`, deux allers-retours)
reste acceptée mais **n'est pas atomique** : elle laisse passer des doublons simultanés. Remplacez-la par `SET NX` ou un
index unique ; dans tous les cas, gardez un traitement idempotent par statut.

### Fonctions de bas niveau

`verifyWebhookSignature(raw, timestamp, signature, secret | secrets, {tolerance?, now?})`,
`signWebhook(secret, timestamp, raw)` (tests de votre point d'accès), `parseWebhookEvent(payload)`.

## Annuaire des IMF

```ts
import { CreditCommerceClient, DirectoryClient } from '@stan-financial/credit-commerce';

const directory = new DirectoryClient();               // cache mémoire 24 h ; option cache: {get, set} (Redis…)
const imfs = await directory.creditCommerceImfs();     // etat = actif ET modules contient credit_commerce
for (const entry of imfs) console.log(entry.id, entry.name, entry.country, entry.externalApiUrl ?? '(à demander à l’IMF)');

// Choisir UNE IMF explicitement : par identifiant "<installation>:<institution>" (le plus sûr), ou par nom / sigle
const imf = imfs.find((entry) => entry.id === process.env.STAN_CC_IMF_ID); // ou entry.acronym === 'MECH'
if (!imf) throw new Error('IMF absente de l’annuaire (ou crédit achat en ligne non ouvert).');
const client = CreditCommerceClient.fromDirectoryEntry(imf, process.env.STAN_CC_API_KEY!); // ConfigurationError si api_externe est null
```

Vérification exacte (§ 3.3 de la doc, SPEC § 15) : armure ou forme compacte, 3 segments, en-tête `fmt/alg/typ`,
Ed25519 sur `segment1.segment2` tels que reçus, clé par `kid`, contenu décodé après la signature, `valid_until`
appliqué, revérification à chaque lecture du cache. **Épinglage** : seule la clé de production `2026-01`
(`PRODUCTION_KEYS`) est acceptée par défaut ; ajoutez la suivante via `trustedKeys` quand l'éditeur l'annonce.
`allowRemoteKeys: true` télécharge `/keys` pour un `kid` inconnu (confiance TLS seule) ; si `/keys` marque le `kid` de
l'enveloppe comme révoqué (`revoked_at` renseigné ou `status: 'revoked'`), l'annuaire est refusé avec
`DirectoryError` de raison `KID_REVOQUE`. Clés `cfg-…` toujours refusées. `verifyDirectory(text, keys, now)` vérifie
hors ligne.

## Bac à sable

Mode de la fiche marchand : `bac_a_sable: true`, canal page seulement, **code de test `123456`** sur la page sécurisée,
approbation et déblocage simulés (§ 14 de la doc).

## Développement

```bash
npm install
npm run typecheck
npm test          # construit dist/esm + dist/cjs puis node --test (88 tests, jeux d'essai ../spec/fixtures)
npm pack --dry-run
```

## Licence

MIT — © Stan Financial.
