# Changelog — stan-financial/credit-commerce

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## [0.1.0] — non publiée / unreleased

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
