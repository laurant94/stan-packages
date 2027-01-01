# Stan — paquets du crédit achat en ligne

SDK et widget pour intégrer le **crédit achat en ligne** (module CreditCommerce, « acheter maintenant, payer par
échéances ») d'une **IMF** équipée du SIG « Stan » dans une boutique en ligne (WooCommerce, PrestaShop, Shopify, site
sur mesure, place de marché).

> [English version](README.en.md) · Référence fonctionnelle : `docs/api_externe.md` du SIG (API `v1`, SIG 2.8.0).

| Paquet | Dossier | Rôle | Registre (non publié) |
|---|---|---|---|
| SDK PHP | [`credit-commerce-php/`](credit-commerce-php/) | serveur, PHP >= 8.1, PSR-18, Laravel facultatif | Packagist `stan-financial/credit-commerce` |
| SDK Node | [`credit-commerce-js/`](credit-commerce-js/) | serveur, Node >= 18, TypeScript, ESM + CJS, sans dépendance | npm `@stan-financial/credit-commerce` |
| Widget | [`credit-commerce-widget/`](credit-commerce-widget/) | navigateur, composant web `<stan-credit-offer>`, **sans clé** | npm `@stan-financial/credit-commerce-widget` |
| Jeux d'essai | [`spec/`](spec/) | requêtes, réponses, erreurs, webhooks, annuaire, statuts partagés par les deux SDK | — |

## Comment les pièces s'assemblent

```mermaid
flowchart LR
    subgraph Navigateur du client
        W["Widget &lt;stan-credit-offer&gt;<br/>(aucune clé)"]
    end
    subgraph Serveur du marchand
        B["3 points d'accès de la boutique<br/>+ SDK serveur (PHP ou Node)<br/>clé X-Api-Key, secret whsec_"]
        H["Réception des webhooks<br/>(signature vérifiée, X-Event-Id dédupliqué)"]
    end
    subgraph "IMF (une installation du SIG par IMF)"
        A["API externe<br/>/api/externe/v1/commerce/*"]
        P["Page sécurisée / application des membres<br/>(consentement du client)"]
    end
    L["Service de licences<br/>annuaire signé Ed25519<br/>licencef.qctgroup.net/api/v1/annuaire"]

    W -- "offres, création, statut (JSON)" --> B
    B -- "HTTPS + X-Api-Key" --> A
    A -- "webhooks signés HMAC" --> H
    W -. "redirection liens.page / QR liens.application" .-> P
    B -. "trouver les IMF (credit_commerce, api_externe)" .-> L
```

1. Le widget demande les **offres** à votre serveur, qui appelle `POST /commerce/offres` avec le SDK.
2. Le client choisit la durée : votre serveur crée la **demande** (`POST /commerce/demandes`, `Idempotency-Key`).
3. Le client donne son **accord à l'IMF** (page sécurisée ou QR code de l'application), jamais à la boutique.
4. L'IMF décide, débloque et prévient votre serveur par **webhook** ; le widget interroge **votre** serveur.
5. Vous livrez **seulement quand `livraison.autorisee === true`** ; ensuite annulations, retours, tableau de bord,
   règlements.

L'**annuaire** (facultatif) liste les IMF qui proposent le crédit achat en ligne (`modules` contient
`credit_commerce`) et l'adresse de leur API externe (`api_externe`) ; la clé et les secrets viennent toujours de l'IMF.

## Règles de sécurité

- **La clé d'application reste sur le serveur** (coffre, variables d'environnement) : jamais dans un navigateur, un
  widget, une application mobile ou un dépôt de code. Le SDK Node refuse de s'exécuter dans un navigateur avec une clé ;
  le widget ne connaît aucune clé.
- **Vérifiez chaque webhook** (HMAC-SHA256 du corps **brut**, temps constant, horodatage ± 5 min) et dédupliquez sur
  `X-Event-Id` ; répondez `401` sinon. Ne faites jamais confiance aux paramètres de `url_retour` : relisez la demande.
- **Aucune donnée personnelle dans les journaux** : les SDK ne journalisent que méthode, chemin, code HTTP, durée,
  `error.code` et `details.motif` — jamais la clé, les corps, les liens de consentement (jeton secret) ni `client.*`.
- Le serveur **recalcule le montant** à partir du panier et ne renvoie au navigateur que le statut des demandes de la
  session courante.
- Annuaire : signature Ed25519 vérifiée avec une **clé épinglée** ; refus d'un annuaire périmé.
- Les refus liés à la conformité sont toujours neutres (`non_eligible`) : ne les commentez pas, proposez un autre moyen
  de paiement.

## Bac à sable

Mode de la fiche marchand (même adresse, même clé) : `bac_a_sable: true`, canal page seulement, **code de test
`123456`** affiché sur la page sécurisée, approbation et déblocage simulés. Scénario de recette : § 14 de la doc.

## Développement

Chaque paquet se construit et se teste dans son dossier (une suite à la fois) :

```bash
cd credit-commerce-php && composer install && vendor/bin/phpunit && vendor/bin/phpstan analyse
cd credit-commerce-js && npm install && npm run typecheck && npm test
cd credit-commerce-widget && npm install && npm test && npm run build
```

Procédure de publication : [CONTRIBUTING.md](CONTRIBUTING.md). Licence MIT — © Stan Financial.

*Documentation rédigée avec l'assistance d'une intelligence artificielle : à vérifier avant tout usage officiel.*
