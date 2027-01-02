# Changelog — @stan-financial/credit-commerce-widget

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## [0.1.1] — 2027-01-02

Version corrective, rétrocompatible / backward-compatible patch release.

### Corrigé / Fixed
- `config` (et `amount`) affectés avant l'enregistrement de l'élément ne sont plus perdus (modèle « upgrade
  property » dans `connectedCallback`).
- CSP stricte sans `'unsafe-inline'` : styles par feuille constructible partagée (`adoptedStyleSheets`) ; repli sur un
  `<style>` unique, conservé entre les rendus, avec nonce facultatif.
- Une réponse `2xx` non JSON de `offers-url` est une erreur (`stan:error`, message « réessayer ») au lieu de masquer
  le widget sans rien signaler.

### Ajouté / Added
- Attribut `nonce` et option `nonce` (`config`, `mountCreditOffer`) pour le `<style>` de repli ; export `STYLES` ; la
  construction écrit l'empreinte CSP du style dans `dist/csp-style-hash.txt`.
- Documentation : propriété `amount`, toutes les options de `mountCreditOffer`, règle de résolution de la langue,
  `stan:status` émis juste après la création, `stan:error` à la première erreur d'une série, attente d'erreur dérivée
  de `polling.initialDelayMs`, section CSP.

## [0.1.0] — 2027-01-02

### Ajouté / Added
- Composant web `<stan-credit-offer>` (Shadow DOM) : offres, information du consommateur (TEG, coût total, montant
  total dû, échéancier), bouton « Payer en plusieurs fois », consentement (page sécurisée, QR code local, lien de
  l'application), suivi du statut avec ralentissement progressif, événements `stan:*`.
- 5 langues (fr, en, es, de, it), thème par propriétés CSS, accessibilité clavier et lecteurs d'écran.
- Bundles ESM et IIFE (`<script>`), budget de taille 18 Kio gzip ; API `mountCreditOffer()`.
- Aucune clé d'API : appels vers les seuls points d'accès du marchand.
