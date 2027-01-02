# @stan-financial/credit-commerce-widget

Widget **navigateur** du crédit achat en ligne du SIG « Stan » : un composant web `<stan-credit-offer>` (Shadow DOM,
sans framework) qui affiche les offres et l'échéancier, le bouton « Payer en plusieurs fois », l'étape de
consentement (page sécurisée de l'IMF ou QR code pour l'application de l'IMF) et suit le statut jusqu'au résultat.

> [English version](README.en.md)

**Aucune clé d'API dans le navigateur, jamais.** Le widget n'appelle que **vos** trois points d'accès ; votre serveur
appelle l'IMF avec le SDK serveur (`stan-financial/credit-commerce` en PHP ou `@stan-financial/credit-commerce` en
Node).

```
Navigateur (widget) ──► votre serveur (SDK + clé) ──► API externe de l'IMF
      ▲                        ▲
      └─ page sécurisée / QR ──┘ webhooks signés
```

## Installation

```bash
npm install @stan-financial/credit-commerce-widget
```

```js
import { defineCreditOffer } from '@stan-financial/credit-commerce-widget';
defineCreditOffer(); // enregistre <stan-credit-offer>
```

Ou sans outil de construction (fichier IIFE, qui enregistre l'élément et expose `window.StanCreditCommerce`) :

```html
<script src="https://cdn.jsdelivr.net/npm/@stan-financial/credit-commerce-widget@0.1.1/dist/stan-credit-offer.iife.js" defer></script>
```

## Utilisation

```html
<stan-credit-offer
  amount="300000"
  offers-url="/api/credit/offers"
  create-url="/api/credit/requests"
  status-url="/api/credit/requests/{id}"
  imf-name="MEC Horizon"
  currency="FCFA"
  lang="fr"></stan-credit-offer>

<script type="module">
  const widget = document.querySelector('stan-credit-offer');
  widget.config = { headers: { 'X-CSRF-Token': csrfToken }, createBody: { cartId: 'cart-42' } };
  widget.addEventListener('stan:completed', (e) => {
    if (e.detail.outcome === 'success') location.href = '/commande/merci';
  });
</script>
```

`config` et `amount` peuvent être affectés **avant** le chargement du script (balise `defer` / `async`, rendu d'un
framework) : à l'enregistrement de l'élément, ces propriétés sont réappliquées par leurs accesseurs (modèle
« upgrade property »), rien n'est perdu.

| Attribut | Rôle |
|---|---|
| `amount` | montant TTC du panier (un changement recharge les offres) |
| `offers-url`, `create-url`, `status-url` | vos points d'accès ; `{id}` est remplacé dans `status-url` (sinon `/{id}` est ajouté) |
| `lang` | `fr`, `en`, `es`, `de`, `it` ; ajouté à la page sécurisée (`langue=`) — voir « Langue » |
| `currency` | libellé de devise (défaut `FCFA` : l'API ne renvoie pas de devise) |
| `product`, `duration` | code produit envoyé aux offres ; durée présélectionnée (mois) |
| `imf-name` | nom de l'IMF affiché (« Crédit proposé par … ») |
| `page-target` | `_self` (défaut) ou `_blank` pour la page sécurisée |
| `theme` | `light` (défaut) ou `dark` |
| `nonce` | nonce CSP du `<style>` de repli (voir « Politique de sécurité du contenu ») |

**Propriétés** : `config` (ci-dessous), `amount` (nombre ; lit et écrit l'attribut `amount`, donc recharge les offres),
`state` (copie en lecture seule de l'état interne). **Méthodes** : `refresh()` (recharge les offres), `reset()` (retour
aux offres, arrête le suivi).

`config` : `headers` (jeton CSRF… jamais une clé du SIG), `credentials` (`same-origin` par défaut), `createBody`
(champs ajoutés à la création, ex. identifiant du panier ; le serveur recalcule le montant), `messages` (surcharge des
textes), `polling` (`initialDelayMs` 5000, `maxDelayMs` 10000, `maxDurationMs` 20 min), `fetch`, `nonce`.

**Langue** : attribut `lang` de l'élément, sinon celui de l'ancêtre le plus proche qui porte `lang`, sinon
`<html lang>` ; la région est retirée (`fr-BJ` → `fr`, `en-GB` → `en`) ; une langue non prise en charge donne `fr`.

### API JavaScript : `mountCreditOffer(target, options)`

Crée un `<stan-credit-offer>` dans `target` (élément ou sélecteur CSS), enregistre l'élément si besoin et le renvoie
(écoutez les événements `stan:*` sur l'élément renvoyé).

| Option | Attribut / propriété |
|---|---|
| `amount` (obligatoire) | `amount` |
| `offersUrl`, `createUrl`, `statusUrl` (obligatoires) | `offers-url`, `create-url`, `status-url` |
| `lang`, `currency`, `product`, `duration` | `lang`, `currency`, `product`, `duration` |
| `imfName`, `pageTarget` (`_self` \| `_blank`), `theme` (`light` \| `dark`) | `imf-name`, `page-target`, `theme` |
| `headers`, `credentials`, `createBody`, `messages`, `fetch`, `polling`, `nonce` | propriété `config` |

### Événements (`bubbles`, `composed`)

| Événement | `detail` |
|---|---|
| `stan:offers-loaded` | `{count, sandbox}` (`count = 0` : le widget se masque, n'affichez pas le moyen de paiement) |
| `stan:offer-selected` | `{offer, duration, product}` (offre au format de l'API) |
| `stan:request-created` | `{id, status, expiresAt}` (jamais les liens, qui portent un jeton) |
| `stan:status` | `{id, status, outcome, deliveryAuthorized}` : émis **juste après la création** (statut initial), puis à chaque changement de statut |
| `stan:completed` | `{id, status, outcome}` : `success`, `refused`, `expired`, `cancelled`, `membership`, `timeout` |
| `stan:other-method` | `{id}` : le client veut un autre moyen de paiement (annulez côté serveur si besoin) |
| `stan:error` | `{stage: 'offers' \| 'create' \| 'status', status}` ; pour `status`, émis seulement à la **première** erreur d'une série d'interrogations (pas à chaque tentative) |

`stan:completed` n'est qu'une **information d'interface** : l'état de la commande se décide côté serveur (webhook ou
`GET /commerce/demandes/{id}`), et l'expédition seulement quand `livraison.autorisee === true`.

**Réponse d'offres invalide** : une réponse `2xx` de `offers-url` qui n'est pas un objet JSON (page HTML d'un proxy,
page de connexion, corps vide) est traitée comme une **erreur** depuis 0.1.1 : message « réessayer » et
`stan:error {stage: 'offers', status: 200}` (en 0.1.0, le widget se masquait sans rien signaler). Un objet JSON sans
offre (`offres: []`) masque toujours le widget.

### Ce qui est affiché (information du consommateur, § 16.3 de la doc)

Pour l'offre choisie : montant de l'achat, apport (taux), montant financé, durée, nombre et montant des échéances,
taux annuel, **TEG**, frais, **coût total du crédit**, **montant total dû**, **montant total de l'achat**, échéancier
indicatif (dépliable) ; mentions « dates indicatives, échéancier définitif au déblocage » et « crédit accordé par l'IMF
sous réserve d'acceptation ; accord donné à l'IMF, jamais à la boutique ». Bandeau « mode test » si `bac_a_sable`.

Consentement : bouton « Continuer sur la page sécurisée » (`liens.page` + `langue=`) et/ou **QR code généré
localement** à partir de `liens.application` (`client://achats/…`, encodeur QR intégré sans dépendance), lien
« Ouvrir l'application », compte à rebours jusqu'à `expire_le`.

**Suivi** : interrogation de **votre** serveur après `polling.initialDelayMs` (5 s), puis × 1,25 à chaque tour jusqu'à
`polling.maxDelayMs` (10 s) ; arrêt sur un statut final ou au bout de `polling.maxDurationMs` (20 min). En cas
d'erreur, l'attente est **dérivée de `initialDelayMs`** : × 2, × 4, × 8… plafonnée à 30 s (10 s, 20 s, 30 s avec les
valeurs par défaut). `en_attente_adhesion` (validation en agence, parfois plusieurs jours) arrête le suivi avec un
message d'information. Les messages de refus sont neutres (jamais de motif).

### Thème

```css
stan-credit-offer {
  --stan-primary: #9c4231; --stan-on-primary: #fff; --stan-radius: 8px; --stan-font: "Inter", sans-serif;
  /* aussi : --stan-bg, --stan-surface, --stan-fg, --stan-muted, --stan-border, --stan-danger, --stan-success,
     --stan-warning, --stan-focus, --stan-max-width */
}
```

Les couleurs par défaut respectent le contraste AA. Parties stylables : `::part(card)`, `::part(title)`,
`::part(button)`. Astuce : `GET /institution/charte` (SDK : `getCharter()`) donne les couleurs de l'IMF.

### Politique de sécurité du contenu (CSP)

Le widget fonctionne avec une CSP stricte **sans `'unsafe-inline'`** :

- Navigateurs récents (Chrome/Edge 73+, Firefox 101+, Safari 16.4+) : la feuille de style est une **feuille
  constructible** partagée (`adoptedStyleSheets`), non soumise à `style-src` ; aucune balise `<style>` n'est créée.
  Exemple de politique suffisante : `script-src 'self'; style-src 'self'; connect-src 'self'`.
- Navigateurs plus anciens : repli sur **un** élément `<style>` dans le Shadow DOM. Autorisez-le
  - soit par un **nonce** : attribut `nonce="…"` sur l'élément (ou option `nonce` de `config` / `mountCreditOffer`,
    prioritaire), le même que dans `style-src 'nonce-…'` ; le nonce est lu à la première construction du style ;
  - soit par son **empreinte** : `style-src 'sha256-…'` avec la valeur écrite par la construction dans
    `dist/csp-style-hash.txt` (elle change à chaque version qui modifie les styles : mettez-la à jour avec le paquet ;
    `STYLES` est aussi exporté pour la calculer vous-même).
- Le widget n'utilise ni attribut `style`, ni gestionnaire d'événement en ligne, ni `eval`. Avec le fichier IIFE servi
  depuis un CDN, ajoutez son origine à `script-src` ; `connect-src` doit autoriser vos trois points d'accès.

### Accessibilité

Boutons et boutons radio natifs (clavier : Tab, flèches, Entrée/Espace), `fieldset`/`legend`, tableau avec en-têtes,
zone `aria-live` pour les changements de statut, focus déplacé sur le titre de chaque étape, QR code avec
`role="img"` et libellé, mouvement réduit respecté (`prefers-reduced-motion`), mise en page fluide (mobile d'abord).

### Taille

Budget : **18 Kio gzip** pour le fichier IIFE complet (élément, 5 langues, encodeur QR) ; actuel : **≈ 16,3 Kio
gzip** (44,9 Kio minifié). Le build échoue si le budget est dépassé.

## Serveur de référence (les trois points d'accès)

Contrat attendu par le widget :

| Point d'accès | Corps reçu | Réponse |
|---|---|---|
| `POST offers-url` | `{amount, product?}` | `data` de `POST /commerce/offres` (SDK : `offers.raw`) |
| `POST create-url` | `{amount, duration, product, ...createBody}` | `{id, statut, expire_le, liens: {page, application}}` |
| `GET status-url` | — | `{id, statut, livraison: {autorisee}}` |

**Règles de sécurité** : recalculez le montant à partir du panier côté serveur (ne faites pas confiance au navigateur),
liez la demande à la commande et à la session, et ne renvoyez le statut que pour une demande de la session courante.

### Express (Node)

```js
import express from 'express';
import { CreditCommerceClient } from '@stan-financial/credit-commerce';

const app = express();
app.use('/api/credit', express.json());
const stan = new CreditCommerceClient({ baseUrl: process.env.STAN_CC_BASE_URL, apiKey: process.env.STAN_CC_API_KEY, language: 'fr' });

app.post('/api/credit/offers', async (req, res) => {
  const cart = await loadCart(req);                              // montant recalculé côté serveur
  const offers = await stan.getOffers({ amount: cart.total, product: req.body.product });
  res.json(offers.raw);
});

app.post('/api/credit/requests', async (req, res) => {
  const cart = await loadCart(req);
  const order = await createPendingOrder(cart);                  // commande « en attente de paiement »
  const { request, idempotencyKey } = await stan.createRequest({
    orderReference: order.reference,
    amount: cart.total,
    duration: Number(req.body.duration),
    product: req.body.product,
    items: cart.lines.map((l) => ({ label: l.name, quantity: l.qty, unitPrice: l.price, reference: l.sku })),
    returnUrl: `https://boutique.example/commande/${order.id}/retour`,
  }, { idempotencyKey: `cmd-${order.id}-${order.paymentAttempt}` });
  await saveOnOrder(order, { creditRequestId: request.id, idempotencyKey, expiresAt: request.expiresAt });
  req.session.creditRequestId = request.id;
  res.json({ id: request.id, statut: request.status, expire_le: request.expiresAt, liens: request.raw.liens });
});

app.get('/api/credit/requests/:id', async (req, res) => {
  if (req.params.id !== req.session.creditRequestId) return res.sendStatus(404); // jamais la demande d'un autre
  const r = await stan.getRequest(req.params.id);  // ou le dernier statut reçu par webhook (au plus 1 appel / 10 s)
  res.json({ id: r.id, statut: r.status, livraison: { autorisee: r.delivery.authorized } });
});
```

### PHP (sans framework, même logique en Laravel)

```php
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Model\Item;

$stan = CreditCommerceClient::create(getenv('STAN_CC_BASE_URL'), getenv('STAN_CC_API_KEY'));
header('Content-Type: application/json');
$input = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];

switch ($route) {
    case 'POST /api/credit/offers':
        $cart = loadCart();
        echo json_encode($stan->getOffers($cart->total, $input['product'] ?? null)->raw, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        break;
    case 'POST /api/credit/requests':
        $cart = loadCart();
        $order = createPendingOrder($cart);
        $result = $stan->createRequest(
            orderReference: $order->reference,
            amount: $cart->total,
            duration: (int) $input['duration'],
            items: array_map(fn ($l) => new Item($l->name, $l->qty, $l->price, $l->sku), $cart->lines),
            returnUrl: "https://boutique.example/commande/{$order->id}/retour",
            product: $input['product'] ?? null,
            idempotencyKey: "cmd-{$order->id}-{$order->paymentAttempt}",
        );
        saveOnOrder($order, $result->request->id, $result->idempotencyKey, $result->request->expiresAt);
        $_SESSION['credit_request_id'] = $result->request->id;
        echo json_encode(['id' => $result->request->id, 'statut' => $result->request->status,
            'expire_le' => $result->request->expiresAt, 'liens' => $result->request->raw['liens'] ?? null], JSON_UNESCAPED_SLASHES);
        break;
    case 'GET /api/credit/requests/{id}':
        if ($id !== ($_SESSION['credit_request_id'] ?? null)) { http_response_code(404); break; }
        $r = $stan->getRequest($id);
        echo json_encode(['id' => $r->id, 'statut' => $r->status, 'livraison' => ['autorisee' => $r->delivery->authorized]]);
        break;
}
```

Les webhooks (`credit_commerce.demande.*`…) se traitent à part, côté serveur, avec `Webhook::verify` (PHP) ou
`verifyWebhook` (Node) : voir les README des SDK serveur.

## Démo et développement

```bash
npm install
npm test                 # vitest + happy-dom : formats, langues, machine à états, suivi (minuteries simulées), QR (décodé par jsQR), DOM
npm run build            # dist/index.js (ESM), dist/auto.js, dist/stan-credit-offer.iife.js, dist/types
npm run screenshot       # captures de demo/index.html (backend simulé) ; PUPPETEER_CORE_PATH et CHROME_PATH configurables
```

`demo/index.html` utilise un backend simulé (`demo/mock-backend.js`) : aucune API réelle, aucune clé.

## Licence

MIT — © Stan Financial.
