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
<script src="https://cdn.jsdelivr.net/npm/@stan-financial/credit-commerce-widget@0.1.0/dist/stan-credit-offer.iife.js" defer></script>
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

API JS minimale : `mountCreditOffer('#credit', { amount, offersUrl, createUrl, statusUrl, lang, imfName, headers,
createBody })` renvoie l'élément. Méthodes de l'élément : `refresh()`, `reset()` ; propriétés `config`, `state`.

| Attribut | Rôle |
|---|---|
| `amount` | montant TTC du panier (un changement recharge les offres) |
| `offers-url`, `create-url`, `status-url` | vos points d'accès ; `{id}` est remplacé dans `status-url` |
| `lang` | `fr`, `en`, `es`, `de`, `it` (défaut : `lang` de la page, sinon `fr`) ; ajouté à la page sécurisée (`langue=`) |
| `currency` | libellé de devise (défaut `FCFA` : l'API ne renvoie pas de devise) |
| `product`, `duration` | code produit envoyé aux offres ; durée présélectionnée |
| `imf-name` | nom de l'IMF affiché (« Crédit proposé par … ») |
| `page-target` | `_self` (défaut) ou `_blank` pour la page sécurisée |
| `theme` | `light` (défaut) ou `dark` |

`config` : `headers` (jeton CSRF… jamais une clé du SIG), `credentials` (`same-origin` par défaut), `createBody`
(champs ajoutés à la création, ex. identifiant du panier), `messages` (surcharge des textes), `polling`
(`initialDelayMs`, `maxDelayMs`, `maxDurationMs`), `fetch`.

### Événements (`bubbles`, `composed`)

| Événement | `detail` |
|---|---|
| `stan:offers-loaded` | `{count, sandbox}` (`count = 0` : le widget se masque, n'affichez pas le moyen de paiement) |
| `stan:offer-selected` | `{offer, duration, product}` (offre au format de l'API) |
| `stan:request-created` | `{id, status, expiresAt}` (jamais les liens, qui portent un jeton) |
| `stan:status` | `{id, status, outcome, deliveryAuthorized}` à chaque changement de statut |
| `stan:completed` | `{id, status, outcome}` : `success`, `refused`, `expired`, `cancelled`, `membership`, `timeout` |
| `stan:other-method` | `{id}` : le client veut un autre moyen de paiement (annulez côté serveur si besoin) |
| `stan:error` | `{stage: 'offers' \| 'create' \| 'status', status}` |

`stan:completed` n'est qu'une **information d'interface** : l'état de la commande se décide côté serveur (webhook ou
`GET /commerce/demandes/{id}`), et l'expédition seulement quand `livraison.autorisee === true`.

### Ce qui est affiché (information du consommateur, § 16.3 de la doc)

Pour l'offre choisie : montant de l'achat, apport (taux), montant financé, durée, nombre et montant des échéances,
taux annuel, **TEG**, frais, **coût total du crédit**, **montant total dû**, **montant total de l'achat**, échéancier
indicatif (dépliable) ; mentions « dates indicatives, échéancier définitif au déblocage » et « crédit accordé par l'IMF
sous réserve d'acceptation ; accord donné à l'IMF, jamais à la boutique ». Bandeau « mode test » si `bac_a_sable`.

Consentement : bouton « Continuer sur la page sécurisée » (`liens.page` + `langue=`) et/ou **QR code généré
localement** à partir de `liens.application` (`client://achats/…`, encodeur QR intégré sans dépendance), lien
« Ouvrir l'application », compte à rebours jusqu'à `expire_le`. Suivi : interrogation de **votre** serveur toutes les
5 à 10 s (× 1,25 à chaque tour ; erreurs : 10 s, 20 s, 30 s max), arrêt sur un statut final ou au bout de 20 min.
`en_attente_adhesion` (validation en agence, parfois plusieurs jours) arrête le suivi avec un message d'information.
Les messages de refus sont neutres (jamais de motif).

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

### Accessibilité

Boutons et boutons radio natifs (clavier : Tab, flèches, Entrée/Espace), `fieldset`/`legend`, tableau avec en-têtes,
zone `aria-live` pour les changements de statut, focus déplacé sur le titre de chaque étape, QR code avec
`role="img"` et libellé, mouvement réduit respecté (`prefers-reduced-motion`), mise en page fluide (mobile d'abord).

### Taille

Budget : **18 Kio gzip** pour le fichier IIFE complet (élément, 5 langues, encodeur QR) ; actuel : **≈ 16,0 Kio
gzip** (43,8 Kio minifié). Le build échoue si le budget est dépassé.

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
