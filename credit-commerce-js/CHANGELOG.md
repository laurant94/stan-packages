# Changelog — @stan-financial/credit-commerce

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## [0.1.1] — 2027-01-02

Version corrective, rétrocompatible / backward-compatible patch release.

### Corrigé / Fixed
- Le constructeur ne lève plus d'erreur sous jsdom / happy-dom : la vérification « navigateur » est ignorée quand
  `process.versions.node` est défini (toujours active dans un vrai navigateur).
- Annuaire : raison `KID_REVOQUE` levée quand `GET /keys` marque révoquée (`revoked_at` renseigné ou
  `status: 'revoked'`) la clé du `kid` de l'enveloppe (avant : `KID_INCONNU`).
- JSDoc de `getDashboard` : 367 jours au plus, `du` ramené à `au` − 365 jours au-delà de 366 jours.
- README (fr, en) : exemple de l'annuaire corrigé (`imf` utilisé hors de la boucle) ; lien `spec/README.md` vers GitHub.

### Ajouté / Added
- Rotation du secret de webhook : `verifyWebhook()` et `verifyWebhookSignature()` acceptent une chaîne ou une liste
  (`WebhookSecret`), temps constant pour chaque candidat.
- Option `allowBrowser` (dangereuse, documentée) pour désactiver la vérification « navigateur ».
- `ReplayStore.claim()` : contrat d'atomicité documenté (Redis `SET NX EX`, index unique) ; forme de 0.1.0 inchangée.
- Documentation : `retryBaseDelayMs` et l'attente réelle (× 1, 2, 4, plafond 8), `allowInsecureHttp`,
  `userAgentSuffix`, `WebhookVerificationError` / `DirectoryError` et leurs raisons, idempotence de `cancelRequest`.

## [0.1.0] — 2027-01-02

### Ajouté / Added
- Client `CreditCommerceClient` des 8 points d'accès `commerce/*` et de `GET /institution/charte` (API externe `v1`,
  SIG 2.8.0) ; modèles typés (noms anglais, objet d'origine dans `raw`).
- `Idempotency-Key` générée automatiquement ou fournie (format vérifié), indicateur `replayed` (`Idempotent-Replay`).
- Nouvelles tentatives sûres (réseau, `429 TROP_DE_REQUETES` avec `Retry-After`, 500/502/503/504) ; `ACCES_BLOQUE`
  jamais retenté.
- Exceptions typées par code d'erreur avec `kind` commun au SDK PHP.
- Statuts (`RequestStatus`, `ShopOrderState`, `PLATFORM_STATES`), `canDeliver()` sur `livraison.autorisee`.
- Webhooks : `verifyWebhook()` (HMAC-SHA256, temps constant, tolérance), `ReplayStore` sur `X-Event-Id`.
- Annuaire : `DirectoryClient` / `DirectoryVerifier` (Ed25519, clé de production épinglée, cache 24 h).
- Builds ESM + CommonJS avec types, aucune dépendance d'exécution (fetch, node:crypto) ; refus d'exécution dans un navigateur avec une clé.
