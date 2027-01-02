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
[`spec/README.md`](https://github.com/laurant94/stan-packages/blob/main/spec/README.md#correspondance-des-champs--field-mapping)
(dans le dépôt complet : le miroir Packagist ne contient pas `spec/`).

`getDashboard(from?, to?)` : 30 derniers jours par défaut ; **367 jours au plus** — au-delà d'un écart de 366 jours
entre `du` et `au`, l'API ramène `du` à `au` − 365 jours. Lisez la période réellement retenue dans `$dashboard->from` /
`$dashboard->to`.

### Configuration (`ClientConfig`)

| Paramètre | Défaut | Rôle |
|---|---|---|
| `baseUrl` | — | adresse de base de l'API externe de l'IMF (`https://` obligatoire, sauf `allowInsecureHttp` en test local) |
| `apiKey` | — | clé d'application (`X-Api-Key`) ; jamais affichée (`__debugInfo` la masque) |
| `timeout` | `15.0` s | délai du client Guzzle créé automatiquement ; passez votre propre client PSR-18 sinon |
| `maxRetries` | `2` | nouvelles tentatives sur erreur réseau, `429 TROP_DE_REQUETES`, `500/502/503/504` |
| `language` | `null` | `Accept-Language` : `fr`, `en`, `es`, `de`, `it` (messages d'erreur traduits) |
| `maxRetryAfter` | `60` s | au-delà, un `Retry-After` n'est pas attendu : l'exception est levée |
| `retryBaseDelayMs` | `1000` ms | base de l'attente entre deux tentatives (voir ci-dessous) |
| `allowInsecureHttp` | `false` | accepte une adresse `http://` — **tests locaux uniquement**, jamais en production |
| `userAgentSuffix` | `null` | ajouté après `stan-credit-commerce-php/0.1.1`, ex. `mon-module/1.2` |

**Attente entre les tentatives** : tentative n → `retryBaseDelayMs` × 2^(n−1), plafonnée à 8 × la base, soit
× 1, × 2, × 4, × 8, × 8… (1 s, 2 s, 4 s, 8 s avec la base par défaut ; avec `maxRetries = 2` : 1 s puis 2 s). Sur
`429 TROP_DE_REQUETES`, l'attente est le `Retry-After` (1 s s'il est absent), dans la limite de `maxRetryAfter`.
`ACCES_BLOQUE` et les autres erreurs 4xx ne sont jamais retentés.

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
- `cancelRequest` : la clé est **exigée mais pas mémorisée** par le serveur (pas de `replayed`) ; l'annulation est
  idempotente par nature : rappeler l'annulation d'une demande déjà `annulee` répond `200` avec son état.

### Erreurs

Toutes les exceptions implémentent `Stan\CreditCommerce\Errors\CreditCommerceException` et exposent `kind()`
(identique au SDK Node). Dans la série 0.1.x, `kind()` est déclarée sur l'interface par une annotation PHPDoc
(`@method string kind()`) et non par une vraie méthode : ajouter une méthode à une interface publiée casserait une
classe tierce qui l'implémente, ce qu'une version corrective ne doit pas faire. Elle deviendra une méthode de
l'interface en 0.2.0 : **attrapez** cette interface, ne l'implémentez pas dans votre code. Les erreurs de l'API étendent `ApiException` : `getErrorCode()` (stable, à tester),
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
| `WebhookVerificationException` (`$e->reason`) | `webhook_verification` | `missing_header`, `invalid_timestamp`, `timestamp_out_of_tolerance`, `signature_mismatch`, `invalid_payload`, `event_id_mismatch` : répondre `401` |
| `DirectoryException` (`$e->reason`) | `directory` | `FORMAT_INVALIDE`, `FMT_INCONNU`, `ALG_NON_SUPPORTE`, `TYPE_INATTENDU`, `KID_INCONNU`, `KID_REVOQUE`, `SIGNATURE_INVALIDE`, `CONTENU_INVALIDE`, `ANNUAIRE_PERIME`, `HTTP` |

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
use Stan\CreditCommerce\Webhook\PdoReplayStore;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;
use Stan\CreditCommerce\Webhook\WebhookVerifier;

// Secret actuel, puis l'ancien pendant une rotation (variable vide ou absente : ignorée)
$verifier = new WebhookVerifier(
    [getenv('STAN_CC_WEBHOOK_SECRET'), getenv('STAN_CC_WEBHOOK_SECRET_PREVIOUS') ?: null],
    new PdoReplayStore($pdo),                           // anti-rejeu ATOMIQUE (index unique)
);

$raw = file_get_contents('php://input');                // corps BRUT, avant tout json_decode
try {
    $event = $verifier->verify($raw, getallheaders());   // tolérance 300 s
} catch (WebhookVerificationException $e) {
    http_response_code(401);                            // $e->reason : signature_mismatch, timestamp_out_of_tolerance…
    exit;
}
if (! $verifier->claimOnce($event)) {                    // déduplication sur X-Event-Id
    http_response_code(204);                             // déjà traité (doublon ou rejeu)
    exit;
}
http_response_code(204);                                 // répondre en moins de 5 s, traiter ensuite en différé
// $event->type, $event->request (objet demande complet), $event->requestRef, $event->return, $event->instalment…
```

Les fonctions statiques restent disponibles : `Webhook::verify($raw, $headers, $secret)`,
`Webhook::verifyRequest($psr7Request, $secret)`, `Webhook::verifySignature(...)`, `Webhook::claimOnce($event, $store)`.

- Signature : `X-Signature: sha256=` + HMAC-SHA256(secret tel quel `whsec_…`, `X-Timestamp` + `"."` + corps brut),
  comparaison en temps constant, horodatage à ± 5 minutes ; `X-Event-Id` doit égaler l'`id` du corps.
- **Rotation du secret** : chaque paramètre `$secret` accepte une chaîne **ou une liste** (`['whsec_nouveau',
  'whsec_ancien']`) ; la signature est acceptée si l'un des secrets correspond (comparaison en temps constant pour
  chacun). Les entrées vides sont ignorées ; une liste vide lève `ConfigurationException`. Retirez l'ancien secret
  une fois la rotation terminée chez l'IMF.
- **Anti-rejeu** (`ReplayStore::claim()`, qui **doit être atomique**) :
  - `PdoReplayStore` — **atomique** : un seul `INSERT` sur une clé primaire (MySQL/MariaDB `INSERT IGNORE`,
    PostgreSQL `ON CONFLICT DO NOTHING`, SQLite `INSERT OR IGNORE`). Table (même SQL sur les trois moteurs, créée par
    `$store->createTable()` ou à placer dans vos migrations, `PdoReplayStore::createTableSql()`) :

    ```sql
    CREATE TABLE IF NOT EXISTS stan_cc_webhook_events (
        event_key  CHAR(64) NOT NULL PRIMARY KEY,  -- sha256 du X-Event-Id
        expires_at BIGINT   NOT NULL               -- horodatage Unix
    );
    ```

    Les lignes expirées sont reprises atomiquement ; `$store->purgeExpired()` les supprime (tâche planifiée).
  - `CacheReplayStore` (Laravel, voir plus bas) — atomique sur les caches `redis`, `memcached`, `database`,
    `dynamodb` (`Cache::add()`).
  - `Psr16ReplayStore` — **non atomique** : PSR-16 n'a pas d'opération « ajouter si absent », `claim()` fait `has()`
    puis `set()` ; deux livraisons simultanées du même événement peuvent toutes deux être traitées. À réserver aux cas
    où un doublon est sans conséquence ou à un seul processus de traitement.
  - `InMemoryReplayStore` — un seul processus (tests, workers longs).
  - Le vôtre : Redis `SET clé 1 NX EX ttl` (vrai si la réponse est `OK`), ou une table à index unique.
- Ordre non garanti, doublons possibles, `demande.debloquee` / `livraison_autorisee` réémis après un retour rejeté :
  traitement **idempotent par statut** ; en cas de doute, relisez la demande (`getRequest`).
- Événements : constantes de `EventType` (les 20 types de la § 11.4). `credit.solde` et `echeance.*` ne portent que
  `{id, reference_commande, statut}` (`$event->requestRef`).
- **Laravel** : `CreditCommerce::verifyWebhook($request)` (voir plus bas) ; excluez la route du contrôle CSRF.
  **PSR-7** : `$verifier->verifyRequest($serverRequest)` ou `Webhook::verifyRequest($serverRequest, $secret)`.

## Annuaire des IMF

```php
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Directory\DirectoryClient;
use Stan\CreditCommerce\Directory\Psr16CacheStore;

$directory = new DirectoryClient(cache: new Psr16CacheStore($psr16Cache)); // TTL 24 h par défaut
$imfs = $directory->creditCommerceImfs();              // etat = actif ET modules contient credit_commerce
foreach ($imfs as $entry) {
    echo $entry->id, ' ', $entry->name, ' ', $entry->country, ' ', $entry->externalApiUrl ?? '(adresse à demander à l\'IMF)', PHP_EOL;
}

// Choisir UNE IMF explicitement : par identifiant "<installation>:<institution>" (le plus sûr), ou par nom / sigle
$imfId = 'inst-7f3a:12';                                // identifiant convenu avec l'IMF (ex. stocké en configuration)
$imf = null;
foreach ($imfs as $entry) {
    if ($entry->id === $imfId) {                        // ou : $entry->acronym === 'MECH', $entry->name === 'MEC Horizon'
        $imf = $entry;
        break;
    }
}
if ($imf === null) {
    throw new RuntimeException('IMF absente de l\'annuaire (ou crédit achat en ligne non ouvert).');
}
$client = CreditCommerceClient::fromDirectoryEntry($imf, $apiKeyRemiseParLImf); // ConfigurationException si api_externe est null
```

- Vérification exacte de la § 3.3 de la doc et de la SPEC § 15 du service de licences : armure
  `FINANCIAL IMF DIRECTORY` (ou forme compacte), 3 segments, en-tête `fmt = 1`, `alg = Ed25519`, `typ = directory`,
  signature Ed25519 sur les octets `segment1.segment2` **tels que reçus** (jamais re-sérialisés), clé choisie par `kid`,
  contenu décodé **après** la signature, `valid_until` dépassé refusé. La signature est revérifiée à chaque lecture du
  cache.
- **Épinglage des clés** : par défaut, seule la clé de production `kid = 2026-01` (embarquée dans `TrustedKeys`) est
  acceptée. Quand l'éditeur annonce une nouvelle clé, ajoutez-la (`trustedKeys: ['2027-01' => '…'] + TrustedKeys::PRODUCTION`).
  `allowRemoteKeys: true` télécharge `GET /api/v1/keys` pour un `kid` inconnu (clé de production non révoquée) :
  plus souple mais moins sûr (confiance dans TLS seul). Si `/keys` marque le `kid` de l'enveloppe comme révoqué
  (`revoked_at` renseigné ou `status = revoked`), l'annuaire est refusé avec `DirectoryException::KID_REVOKED`
  (`KID_REVOQUE`). Les clés de configuration (`cfg-…`) sont toujours refusées.
- L'annuaire est une **indication** : la vérité reste la réponse de l'API (`403 REGLE_METIER module_desactive`).
  Une IMF absente (SIG antérieur à 2.8.0, application des membres non ouverte) peut tout de même proposer le crédit.

## Laravel (facultatif)

Le fournisseur `Stan\CreditCommerce\Laravel\CreditCommerceServiceProvider` est découvert automatiquement ; il ne
se charge que si Laravel est présent (`php artisan vendor:publish --tag=credit-commerce-config`).

| Variable | Clé de configuration | Défaut |
|---|---|---|
| `STAN_CC_BASE_URL`, `STAN_CC_API_KEY` | `base_url`, `api_key` | — |
| `STAN_CC_TIMEOUT` | `timeout` | `15` s |
| `STAN_CC_MAX_RETRIES` | `max_retries` | `2` |
| `STAN_CC_MAX_RETRY_AFTER` | `max_retry_after` | `60` s |
| `STAN_CC_RETRY_BASE_DELAY_MS` | `retry_base_delay_ms` | `1000` |
| `STAN_CC_USER_AGENT_SUFFIX` | `user_agent_suffix` | — |
| `STAN_CC_LANGUAGE` | `language` | — (pas d'`Accept-Language`) |
| `STAN_CC_LOG_CHANNEL` | `log_channel` | canal par défaut |
| `STAN_CC_WEBHOOK_SECRET` | `webhook_secret` | — |
| `STAN_CC_WEBHOOK_SECRET_PREVIOUS` | `previous_webhook_secret` | — (rotation : essayé en second) |
| `STAN_CC_WEBHOOK_TOLERANCE` | `webhook_tolerance` | `300` s |
| `STAN_CC_WEBHOOK_REPLAY_STORE` | `webhook_replay_store` | `cache` (`Cache::add`) ; `none` pour désactiver |
| `STAN_CC_WEBHOOK_REPLAY_CACHE` | `webhook_replay_cache` | cache par défaut (ex. `redis`) |
| `STAN_CC_WEBHOOK_REPLAY_TTL` | `webhook_replay_ttl` | `604800` s (7 jours) |

Une variable **vide** (`STAN_CC_LANGUAGE=`, `STAN_CC_LOG_CHANNEL=`) vaut « non renseignée » : la valeur par défaut
s'applique. Si vous aviez publié la configuration en 0.1.0, republiez-la (`--force`) ou ajoutez les nouvelles clés.

Client : `app(CreditCommerceClient::class)` ou la façade `CreditCommerce::getOffers(300000)`. Webhooks :

```php
use Illuminate\Http\Request;
use Stan\CreditCommerce\Laravel\Facades\CreditCommerce;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;

// routes/api.php (pas de contrôle CSRF) ; dans routes/web.php, excluez la route du contrôle CSRF
Route::post('/webhooks/stan', function (Request $request) {
    try {
        $event = CreditCommerce::verifyWebhook($request);   // webhook_secret, puis previous_webhook_secret
    } catch (WebhookVerificationException) {
        return response()->noContent(401);
    }
    if (! CreditCommerce::claimWebhookOnce($event)) {       // Cache::add : atomique sur redis / memcached / database
        return response()->noContent();                      // doublon ou rejeu
    }
    ProcessStanEvent::dispatch($event->id, $event->type, $event->data);
    return response()->noContent();
});
```

Liaisons : `WebhookVerifier` (alias `stan.credit-commerce.webhooks`, aussi `CreditCommerce::webhooks()`) et
`ReplayStore` (`CacheReplayStore`, seulement si votre application n'en lie pas déjà un : liez
`ReplayStore::class` à un `PdoReplayStore` pour utiliser votre base). Un module multi-IMF crée un client et un
vérificateur par IMF.

## Bac à sable

Mode de la fiche marchand (même adresse, même clé) : `bac_a_sable: true` partout, canal **page** seulement, `http`
accepté pour `url_retour`, page sécurisée avec **code de test `123456`** affiché, approbation et déblocage simulés,
retours exécutés immédiatement, aucun événement `credit.solde` / `echeance.*`. Scénario de recette minimal : § 14 de la
doc.

## Tests et qualité

```bash
composer install
vendor/bin/phpunit        # 108 tests, avec les jeux d'essai partagés ../spec/fixtures
vendor/bin/phpstan analyse # niveau 8
```

Les tests lisent `../spec/fixtures` (monorepo) : ils doivent être lancés depuis le dépôt complet.

## Licence

MIT — © Stan Financial. Voir [LICENSE](LICENSE).
