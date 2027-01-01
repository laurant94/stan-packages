# stan-financial/credit-commerce (PHP)

SDK **serveur** PHP de l'**API externe du crédit achat en ligne** (module CreditCommerce) du SIG « Stan » :
offres, demandes de crédit, annulations, retours, tableau de bord, règlements, vérification des **webhooks** et de
l'**annuaire signé** des IMF.

> [English version](README.en.md) · Référence de l'API : `docs/api_externe.md` du SIG (version de l'API `v1`, SIG 2.8.0).

> Le dépôt `laurant94/stan-credit-commerce-php` est un **miroir en lecture seule**, alimenté automatiquement : les
> questions, signalements et propositions de modification se font sur
> [laurant94/stan-packages](https://github.com/laurant94/stan-packages).

- PHP **>= 8.1**, sans dépendance à un framework (PSR-18 / PSR-17 via `php-http/discovery`, Guzzle utilisé
  automatiquement s'il est installé) ; intégration **Laravel facultative** (fournisseur de service et façade).
- Ed25519 par `ext-sodium`, sinon `paragonie/sodium_compat` (PHP pur).
- La **clé d'application reste sur votre serveur** : jamais dans un navigateur, une application mobile ou un dépôt.
  Côté navigateur, utilisez `@stan-financial/credit-commerce-widget`, qui appelle **votre** serveur.

## Installation

```bash
composer require stan-financial/credit-commerce
# client HTTP si votre projet n'en a pas déjà un (PSR-18) :
composer require guzzlehttp/guzzle
```

## Démarrage rapide

```php
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Model\Customer;
use Stan\CreditCommerce\Model\Item;

$client = new CreditCommerceClient(new ClientConfig(
    baseUrl: 'https://sig.imf.example/api/externe/v1', // une adresse PAR IMF (annuaire : api_externe)
    apiKey: getenv('STAN_CC_API_KEY'),                 // X-Api-Key, remise par l'IMF
    language: 'fr',                                    // Accept-Language : fr, en, es, de, it
));

// 1. Offres (aucune donnée du client)
$offers = $client->getOffers(amount: 300000);
if (! $offers->hasOffers()) { /* ne pas afficher « Payer à crédit » */ }
$offer = $offers->offers[0];
echo $offer->teg, ' ', $offer->totalCost, ' ', $offer->totalDue; // 12.84 9540 279540

// 2. Demande liée à la commande (Idempotency-Key générée si absente)
$result = $client->createRequest(
    orderReference: 'CMD-2026-001542',
    amount: 300000,
    duration: 6,
    items: [new Item('Réfrigérateur 200 L', 1, 300000, 'SKU-REF-200')],
    returnUrl: 'https://boutique.example/commande/1542/retour',
    product: 'ACHAT-EN-LIGNE',
    customer: new Customer(lastName: 'KOFFI', firstName: 'Ama', phone: '+22900000000'), // facultatif
);
// À enregistrer IMMÉDIATEMENT sur la commande :
$order->credit_request_id = $result->request->id;
$order->idempotency_key = $result->idempotencyKey;   // pour rejouer la même création après une coupure
$order->expires_at = $result->request->expiresAt;
// Liens de consentement (jeton secret : ne pas journaliser, n'envoyer qu'au client concerné)
$pageUrl = $result->request->links?->page;          // redirection du navigateur
$appLink = $result->request->links?->app;           // QR code pour l'application de l'IMF

// 3. Retour sur url_retour : les paramètres ne sont pas signés, relisez TOUJOURS la demande
$request = $client->getRequest($order->credit_request_id);
if (! $request->matchesOrder($order->reference, $order->total)) { /* refuser */ }
if ($request->canDeliver()) { /* livraison.autorisee === true : expédier */ }
```

## Référence de l'API publique

| Méthode | Point d'accès | Portée |
|---|---|---|
| `getOffers(amount, product?, duration?)` → `OffersResult` | `POST /commerce/offres` | `COMMERCE_API.OFFRES` |
| `createRequest(orderReference, amount, duration, items, returnUrl, product?, channels?, customer?, idempotencyKey?)` → `CreateRequestResult {request, idempotencyKey, replayed}` | `POST /commerce/demandes` | `COMMERCE_API.DEMANDES` |
| `getRequest(id)` → `CreditRequest` | `GET /commerce/demandes/{id}` | `COMMERCE_API.DEMANDES` |
| `listRequests(status?, orderReference?, from?, to?, page?, perPage?)` → `Page<CreditRequest>` | `GET /commerce/demandes` | `COMMERCE_API.DEMANDES` |
| `iterateRequests(...)` → `Generator<CreditRequest>` (toutes les pages, 100 par page) | idem | idem |
| `cancelRequest(id, reason?, idempotencyKey?)` → `CreditRequest` | `POST /commerce/demandes/{id}/annulation` | `COMMERCE_API.DEMANDES` |
| `createReturn(id, reason, amount?, idempotencyKey?)` → `ReturnResult {request, return, idempotencyKey, replayed}` | `POST /commerce/demandes/{id}/retour` | `COMMERCE_API.RETOURS` |
| `getDashboard(from?, to?)` → `Dashboard` | `GET /commerce/tableau-de-bord` | `COMMERCE_API.TABLEAU_DE_BORD` |
| `listSettlements(from?, to?, page?, perPage?)` / `iterateSettlements(...)` → `Page<Settlement>` | `GET /commerce/reglements` | `COMMERCE_API.TABLEAU_DE_BORD` |
| `getCharter()` → `Charter` | `GET /institution/charte` | clé seule |

Les modèles exposent des **noms anglais** (`orderReference`, `financedAmount`, `delivery->authorized`…) et gardent
l'objet d'origine dans `->raw` (noms de l'API, à transmettre tel quel au widget). Table complète de correspondance :
[`spec/README.md`](../spec/README.md#correspondance-des-champs--field-mapping).

### Configuration (`ClientConfig`)

| Paramètre | Défaut | Rôle |
|---|---|---|
| `baseUrl` | — | adresse de base de l'API externe de l'IMF (`https://` obligatoire, sauf `allowInsecureHttp` en test local) |
| `apiKey` | — | clé d'application (`X-Api-Key`) ; jamais affichée (`__debugInfo` la masque) |
| `timeout` | `15.0` s | délai du client Guzzle créé automatiquement ; passez votre propre client PSR-18 sinon |
| `maxRetries` | `2` | nouvelles tentatives sur erreur réseau, `429 TROP_DE_REQUETES`, `500/502/503/504` (attente 1 s, 2 s, 4 s…) |
| `language` | `null` | `Accept-Language` (messages d'erreur traduits) |
| `maxRetryAfter` | `60` s | au-delà, un `Retry-After` n'est pas attendu : l'exception est levée |
| `userAgentSuffix` | `null` | ajouté à `stan-credit-commerce-php/0.1.0` |

Journalisation : passez un `Psr\Log\LoggerInterface` au constructeur. Seuls méthode, chemin, code HTTP, durée,
tentative, `error.code` et `details.motif` sont journalisés — **jamais** la clé, les corps, les liens de consentement
ni les données du client (§ 15.8 de la doc).

**Pas d'option « bac à sable »** : le bac à sable est un **mode de la fiche marchand** (même adresse, même clé). La
valeur qui fait foi est `$offers->sandbox` / `$request->sandbox` (`bac_a_sable`).

### Idempotence

- `createRequest`, `cancelRequest` et `createReturn` envoient une `Idempotency-Key` (UUID v4 générée, ou la vôtre :
  8 à 100 caractères `A-Z a-z 0-9 . _ : -`, vérifiée localement).
- Conservez `$result->idempotencyKey` sur la tentative de paiement ; après une coupure (`TransportException`, qui
  porte aussi `getIdempotencyKey()`), rejouez **la même requête avec la même clé** : vous obtenez la même demande,
  `$result->replayed === true` (en-tête `Idempotent-Replay: true`).
- Nouvelle tentative de paiement après un refus ou une expiration = **nouvelle clé** = nouvelle demande.
- Les nouvelles tentatives automatiques réutilisent la même clé : elles sont donc sans risque de doublon.

### Erreurs

Toutes les exceptions implémentent `Stan\CreditCommerce\Errors\CreditCommerceException` et exposent `kind()`
(identique au SDK Node). Les erreurs de l'API étendent `ApiException` : `getErrorCode()` (stable, à tester),
`getMessage()` (traduit, à afficher), `getDetails()`, `getHttpStatus()`, `getRetryAfter()`, `getRequestId()`
(seulement si le serveur en envoie un : l'API du SIG n'en envoie pas à ce jour).

| Exception | `kind()` | Codes |
|---|---|---|
| `ValidationException` (`getFieldErrors()`) | `validation` | `ERREUR_VALIDATION` (422) |
| `BusinessRuleException` (`getReason()` = `details.motif`, `getCurrentStatus()`) | `business_rule` | `REGLE_METIER` (403/409/422) |
| `IdempotencyRequiredException` / `IdempotencyConflictException` | `idempotency_required` / `idempotency_conflict` | `IDEMPOTENCE_REQUISE` (400) / `IDEMPOTENCE_CONFLIT` (409) |
| `MerchantInactiveException` | `merchant_inactive` | `MARCHAND_INACTIF` (403) : désactivez temporairement le moyen de paiement |
| `AuthenticationException` | `authentication` | `CLE_MANQUANTE`, `CLE_INVALIDE`, `CLE_NON_AUTORISEE`, `CLE_DESACTIVEE`, `CLE_EXPIREE`, `APPLICATION_DESACTIVEE`, `APPLICATION_EXPIREE` |
| `IpNotAllowedException` | `ip_not_allowed` | `IP_NON_AUTORISEE` (403) |
| `PermissionException` | `permission` | `PERMISSION_REFUSEE` (403, portée manquante) |
| `LicenceException` | `licence` | `MODULE_NON_AUTORISE`, `LICENCE_RESTREINTE` (403) |
| `NotFoundException` | `not_found` | `RESSOURCE_INTROUVABLE`, `ROUTE_INCONNUE` (404) |
| `RateLimitException` | `rate_limit` | `TROP_DE_REQUETES` (429, `Retry-After`) |
| `AccessBlockedException` | `access_blocked` | `ACCES_BLOQUE` (429 puis 403) : **jamais** retenté automatiquement |
| `ServerException` | `server` | `ERREUR_INTERNE`, tout 5xx |
| `TransportException` | `transport` | aucune réponse (réseau, délai) |
| `UnexpectedResponseException` | `unexpected_response` | réponse hors enveloppe JSON (mauvaise adresse, proxy) |
| `ConfigurationException` | `configuration` | erreur d'utilisation détectée localement |

Les motifs de `REGLE_METIER` sont des constantes de `BusinessRuleException` (`MODULE_DISABLED`,
`CANCELLATION_IMPOSSIBLE`, `RETURN_AMOUNT_INVALID`, `NOT_ELIGIBLE`…). Un refus lié à la conformité est toujours
présenté sous le motif neutre `non_eligible` : ne le commentez pas, proposez un autre moyen de paiement.

### Statuts

`Stan\CreditCommerce\Status\RequestStatus` (énumération de tous les statuts de la § 9) : `isFinal()`, `isRefused()`,
`isPending()`, `canCancel()`, `canReturn()`, `isDisbursed()`, `event()`, `shopState(bool $deliveryAuthorized)`.
Sur une demande : `$request->statusEnum()`, `isFinal()`, `canDeliver()` (**critère de livraison :
`livraison.autorisee === true`, jamais le statut**), `shopState()`, `matchesOrder()`.

`ShopOrderState` propose l'état de commande (§ 15.4) et ses équivalents `woocommerce()`, `prestashop()`, `shopify()`
(`null` = garder l'état courant et ajouter une note ou un remboursement) et `action()`. Ce sont des suggestions.

## Webhooks

```php
use Stan\CreditCommerce\Webhook\Webhook;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;

$raw = file_get_contents('php://input');                // corps BRUT, avant tout json_decode
try {
    $event = Webhook::verify($raw, getallheaders(), getenv('STAN_CC_WEBHOOK_SECRET')); // tolérance 300 s
} catch (WebhookVerificationException $e) {
    http_response_code(401);                            // $e->reason : signature_mismatch, timestamp_out_of_tolerance…
    exit;
}
if (! Webhook::claimOnce($event, $replayStore)) {        // déduplication sur X-Event-Id
    http_response_code(204);                             // déjà traité (doublon ou rejeu)
    exit;
}
http_response_code(204);                                 // répondre en moins de 5 s, traiter ensuite en différé
// $event->type, $event->request (objet demande complet), $event->requestRef, $event->return, $event->instalment…
```

- Signature : `X-Signature: sha256=` + HMAC-SHA256(secret tel quel `whsec_…`, `X-Timestamp` + `"."` + corps brut),
  comparaison en temps constant, horodatage à ± 5 minutes ; `X-Event-Id` doit égaler l'`id` du corps.
- `$replayStore` : implémentez `ReplayStore::claim()` sur une table à index unique (recommandé) ou Redis `SET NX` ;
  `Psr16ReplayStore` (cache PSR-16) et `InMemoryReplayStore` (tests) sont fournis.
- Ordre non garanti, doublons possibles, `demande.debloquee` / `livraison_autorisee` réémis après un retour rejeté :
  traitement **idempotent par statut** ; en cas de doute, relisez la demande (`getRequest`).
- Événements : constantes de `EventType` (les 20 types de la § 11.4). `credit.solde` et `echeance.*` ne portent que
  `{id, reference_commande, statut}` (`$event->requestRef`).
- **Laravel** : `Webhook::verify($request->getContent(), $request->headers->all(), $secret)` ; excluez la route du
  contrôle CSRF. **PSR-7** : `Webhook::verifyRequest($serverRequest, $secret)`.

## Annuaire des IMF

```php
use Stan\CreditCommerce\Directory\DirectoryClient;

$directory = new DirectoryClient(cache: new Psr16CacheStore($psr16Cache)); // TTL 24 h par défaut
foreach ($directory->creditCommerceImfs() as $imf) {   // etat = actif ET modules contient credit_commerce
    echo $imf->name, ' ', $imf->country, ' ', $imf->externalApiUrl ?? '(adresse à demander à l\'IMF)';
}
$client = CreditCommerceClient::fromDirectoryEntry($imf, $apiKeyRemiseParLImf);
```

- Vérification exacte de la § 3.3 de la doc et de la SPEC § 15 du service de licences : armure
  `FINANCIAL IMF DIRECTORY` (ou forme compacte), 3 segments, en-tête `fmt = 1`, `alg = Ed25519`, `typ = directory`,
  signature Ed25519 sur les octets `segment1.segment2` **tels que reçus** (jamais re-sérialisés), clé choisie par `kid`,
  contenu décodé **après** la signature, `valid_until` dépassé refusé. La signature est revérifiée à chaque lecture du
  cache.
- **Épinglage des clés** : par défaut, seule la clé de production `kid = 2026-01` (embarquée dans `TrustedKeys`) est
  acceptée. Quand l'éditeur annonce une nouvelle clé, ajoutez-la (`trustedKeys: ['2027-01' => '…'] + TrustedKeys::PRODUCTION`).
  `allowRemoteKeys: true` télécharge `GET /api/v1/keys` pour un `kid` inconnu (clé de production non révoquée) :
  plus souple mais moins sûr (confiance dans TLS seul). Les clés de configuration (`cfg-…`) sont toujours refusées.
- L'annuaire est une **indication** : la vérité reste la réponse de l'API (`403 REGLE_METIER module_desactive`).
  Une IMF absente (SIG antérieur à 2.8.0, application des membres non ouverte) peut tout de même proposer le crédit.

## Laravel (facultatif)

Le fournisseur `Stan\CreditCommerce\Laravel\CreditCommerceServiceProvider` est découvert automatiquement ; il ne
se charge que si Laravel est présent. Variables : `STAN_CC_BASE_URL`, `STAN_CC_API_KEY`, `STAN_CC_WEBHOOK_SECRET`,
`STAN_CC_TIMEOUT`, `STAN_CC_MAX_RETRIES`, `STAN_CC_LANGUAGE`, `STAN_CC_LOG_CHANNEL`
(`php artisan vendor:publish --tag=credit-commerce-config`). Puis `app(CreditCommerceClient::class)` ou la façade
`CreditCommerce::getOffers(300000)`. Un module multi-IMF crée un client par IMF.

## Bac à sable

Mode de la fiche marchand (même adresse, même clé) : `bac_a_sable: true` partout, canal **page** seulement, `http`
accepté pour `url_retour`, page sécurisée avec **code de test `123456`** affiché, approbation et déblocage simulés,
retours exécutés immédiatement, aucun événement `credit.solde` / `echeance.*`. Scénario de recette minimal : § 14 de la
doc.

## Tests et qualité

```bash
composer install
vendor/bin/phpunit        # 96 tests, avec les jeux d'essai partagés ../spec/fixtures
vendor/bin/phpstan analyse # niveau 8
```

Les tests lisent `../spec/fixtures` (monorepo) : ils doivent être lancés depuis le dépôt complet.

## Licence

MIT — © Stan Financial. Voir [LICENSE](LICENSE).
