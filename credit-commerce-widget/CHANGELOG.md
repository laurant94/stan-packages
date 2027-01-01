# Changelog — @stan-financial/credit-commerce-widget

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## [0.1.0] — non publiée / unreleased

### Ajouté / Added
- Composant web `<stan-credit-offer>` (Shadow DOM) : offres, information du consommateur (TEG, coût total, montant
  total dû, échéancier), bouton « Payer en plusieurs fois », consentement (page sécurisée, QR code local, lien de
  l'application), suivi du statut avec ralentissement progressif, événements `stan:*`.
- 5 langues (fr, en, es, de, it), thème par propriétés CSS, accessibilité clavier et lecteurs d'écran.
- Bundles ESM et IIFE (`<script>`), budget de taille 18 Kio gzip ; API `mountCreditOffer()`.
- Aucune clé d'API : appels vers les seuls points d'accès du marchand.
