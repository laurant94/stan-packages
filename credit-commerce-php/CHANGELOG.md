# Changelog — stan-financial/credit-commerce

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## [0.1.1] — 2027-01-02

Version corrective, rétrocompatible / backward-compatible patch release.

### Corrigé / Fixed
- README (fr, en) : exemple de l'annuaire corrigé (`$imf` utilisé hors de la boucle) — sélection explicite d'une IMF
  par identifiant, nom ou sigle ; lignes `use` complètes (`Psr16CacheStore`…) ; lien `spec/README.md` vers GitHub
  (le miroir Packagist n'a pas `spec/`).
- Laravel : `webhook_secret` est enfin utilisé ; variables d'environnement vides (`STAN_CC_LANGUAGE=`,
  `STAN_CC_LOG_CHANNEL=`, `STAN_CC_TIMEOUT=`…) traitées comme non renseignées (plus d'exception ni de canal de
  journalisation inexistant).
- Annuaire : `KID_REVOQUE` (`DirectoryException::KID_REVOKED`) est levé quand `GET /keys` marque révoquée
  (`revoked_at` renseigné ou `status = revoked`) la clé du `kid` de l'enveloppe (avant : `KID_INCONNU`).
- Docblock et README de `getDashboard` : 367 jours au plus, `du` ramené à `au` − 365 jours au-delà de 366 jours.

### Ajouté / Added
- Rotation du secret de webhook : `Webhook::verify()`, `verifyRequest()`, `verifySignature()` acceptent une chaîne ou
  une liste de secrets (temps constant pour chacun).
- `WebhookVerifier` (secrets, tolérance, magasin anti-rejeu facultatif) ; Laravel : liaison `WebhookVerifier`,
  `CreditCommerce::verifyWebhook($request)`, `CreditCommerce::claimWebhookOnce($event)`, `CreditCommerce::webhooks()`.
- Anti-rejeu atomique : `PdoReplayStore` (INSERT sur clé primaire, MySQL/MariaDB, PostgreSQL, SQLite ;
  `createTable()`, `createTableSql()`, `purgeExpired()`) ; Laravel `CacheReplayStore` (`Cache::add()`), lié à
  `ReplayStore` si l'application n'en lie pas.
- Configuration Laravel : `previous_webhook_secret` (`STAN_CC_WEBHOOK_SECRET_PREVIOUS`), `max_retry_after`,
  `retry_base_delay_ms`, `user_agent_suffix`, `webhook_tolerance`, `webhook_replay_store`, `webhook_replay_cache`,
  `webhook_replay_ttl`.
- Documentation : `retryBaseDelayMs` et l'attente réelle (× 1, 2, 4, plafond 8), `allowInsecureHttp`,
  `userAgentSuffix`, raisons de `WebhookVerificationException` / `DirectoryException`, idempotence de
  `cancelRequest` (clé non mémorisée), limite non atomique de `Psr16ReplayStore`.
- `CreditCommerceException` : `kind()` déclarée par `@method` (une méthode d'interface le sera en 0.2.0 : l'ajouter
  dans une version corrective casserait les implémentations tierces).

## [0.1.0] — 2027-01-02

### Ajouté / Added
- Client `CreditCommerceClient` des 8 points d'accès `commerce/*` et de `GET /institution/charte` (API externe `v1`,
  SIG 2.8.0) ; modèles typés (noms anglais, objet d'origine dans `raw`).
- `Idempotency-Key` générée automatiquement ou fournie (format vérifié), indicateur `replayed` (`Idempotent-Replay`).
- Nouvelles tentatives sûres (réseau, `429 TROP_DE_REQUETES` avec `Retry-After`, 500/502/503/504) ; `ACCES_BLOQUE`
  jamais retenté.
- Exceptions typées par code d'erreur avec `kind()` commun au SDK Node.
- Statuts (`RequestStatus`, `ShopOrderState`), `canDeliver()` sur `livraison.autorisee`.
- Webhooks : `Webhook::verify()` (HMAC-SHA256, temps constant, tolérance), `ReplayStore` sur `X-Event-Id`.
- Annuaire : `DirectoryClient` / `DirectoryVerifier` (Ed25519, clé de production épinglée, cache 24 h).
- Intégration Laravel facultative (fournisseur de service, façade, configuration).
