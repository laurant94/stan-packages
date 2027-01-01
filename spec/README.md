# spec/ — jeux d'essai partagés / shared fixtures

**FR** — Ce dossier est la référence commune des deux SDK serveur (PHP et Node). Les deux suites de tests lisent
**les mêmes fichiers** : si un SDK s'écarte de l'autre (chemin, corps, en-têtes, correspondance des erreurs, statuts,
signature), un test échoue.

**EN** — This folder is the common reference of both server SDKs (PHP and Node). Both test suites read **the same
files**: if one SDK drifts from the other (path, body, headers, error mapping, statuses, signature), a test fails.

| Fichier / File | Contenu / Content |
|---|---|
| `fixtures/api/*.json` | Requêtes et réponses de `docs/api_externe.md` (§ 5.5, 8.1 à 8.8) / requests and responses of the doc |
| `fixtures/errors/*.json` | Enveloppes d'erreur + `expected.kind` et `expected.retryAfter` / error envelopes + expected mapping |
| `fixtures/webhooks/*.json` | Livraisons de webhooks signées (corps brut, en-têtes) / signed webhook deliveries (raw body, headers) |
| `fixtures/webhooks/signature-vectors.json` | Vecteurs de signature (valide, expirée, corps ou horodatage modifié, mauvais secret) |
| `fixtures/directory/directory-vector.json` | Annuaire signé avec une **clé de test** (jamais la clé de production) |
| `fixtures/statuses.json` | Statuts : final, refus, annulable, retournable, événement, état de boutique (§ 9 et 15.4) |
| `tools/generate-vectors.mjs` | Régénère les vecteurs cryptographiques / regenerates the crypto vectors (`node spec/tools/generate-vectors.mjs`) |

**Provenance** — Les exemples de la doc abrégés par `"…"` (objet `offre` de la demande, objet `demande` des webhooks)
ont été complétés avec les valeurs du **même exemple** de la doc (offre de 8.1, demande de 8.3). Les messages d'erreur
non cités par la doc sont des textes indicatifs : un programme teste `error.code`, jamais `error.message`.
Données fictives uniquement (« KOFFI Ama », `+22900000000`, `boutique.example`, `sig.imf.example`) ; aucun secret réel
(`whsec_TEST…`, jetons `TEST-TOKEN-NOT-A-SECRET…`).

**Provenance (EN)** — Examples abbreviated with `"…"` in the doc were completed with the values of the **same**
example of the doc. Error messages not quoted by the doc are indicative. Fictional data only; no real secret.

## Correspondance des champs / field mapping

Les deux SDK exposent des noms anglais identiques ; l'objet d'origine reste disponible dans `raw` (noms de l'API).
Both SDKs expose identical English names; the original object stays available in `raw` (API names).

| API | SDK | | API | SDK |
|---|---|---|---|---|
| `reference_commande` | `orderReference` | | `montant_commande` | `orderAmount` |
| `statut` | `status` | | `apport` | `downPayment` |
| `bac_a_sable` | `sandbox` | | `taux_apport` | `downPaymentRate` |
| `duree_mois` | `durationMonths` | | `montant_finance` | `financedAmount` |
| `nombre_echeances` | `instalmentCount` | | `frais` | `fees` |
| `periodicite` | `periodicity` | | `interets` | `interest` |
| `taux_annuel` | `annualRate` | | `cout_total` | `totalCost` |
| `teg` | `teg` | | `montant_total_du` | `totalDue` |
| `plafond_usure` | `usuryCap` | | `montant_total_achat` | `totalPurchaseAmount` |
| `conforme_usure` | `usuryCompliant` | | `echeance_moyenne` | `averageInstalment` |
| `echeancier[]` `{numero, date, capital, interets, montant}` | `schedule[]` `{number, date, principal, interest, amount}` | | `livraison` (offre) | `deliveryRule` |
| `produit {code, nom}` | `product {code, name}` | | `exclues[] {produit, duree, motif}` | `excluded[] {product, duration, reason}` |
| `articles[] {libelle, quantite, prix_unitaire, reference}` | `items[] {label, quantity, unitPrice, reference}` | | `canaux` | `channels` |
| `cree_le`, `expire_le` | `createdAt`, `expiresAt` | | `consentement {canal, le}` | `consent {channel, at}` |
| `decision {mode, le, motif}` | `decision {mode, at, reason}` | | `deblocage {le, montant_credite, commission}` | `disbursement {at, creditedAmount, commission}` |
| `echec {code}` | `failure {code}` | | `livraison {regle, autorisee, autorisee_le}` | `delivery {rule, authorized, authorizedAt}` |
| `credit {numero, echeancier[{numero, date, montant, reste_du, reglee}]}` | `credit {number, schedule[{number, date, amount, remainingDue, paid}]}` | | `annulation {le, motif}` | `cancellation {at, reason}` |
| `adhesion {statut, validation, creee_le, validee_le, refusee_le}` | `membership {status, validation, createdAt, validatedAt, refusedAt}` | | `montant_retourne` | `returnedAmount` |
| `liens {page, application}` | `links {page, app}` | | `retours[]` | `returns[]` |
| retour `{id, type, montant, motif, statut, origine, validation_requise, debit_marchand, commission_rendue, apport_rendu_au_client, cree_le, valide_le, effectue_le, rejete_le, motif_rejet, relance_jusqu_au}` | `{id, type, amount, reason, status, origin, validationRequired, merchantDebit, commissionRefunded, downPaymentRefundedToCustomer, createdAt, validatedAt, executedAt, rejectedAt, rejectionReason, retryUntil}` | | | |
| règlement `{demande, reference_commande, debloquee_le, apport_credite, montant_finance, commission, net_credite, total_credite, retours[{id, effectue_le, debit, commission_rendue}]}` | `{requestId, orderReference, disbursedAt, downPaymentCredited, financedAmount, commission, netCredited, totalCredited, returns[{id, executedAt, debit, commissionRefunded}]}` | | | |
| charte `{institution, nom_commercial, sigle, slogan, couleur_principale, couleur_secondaire, logo_url, logo_sombre_url, maj}` | `{institution, tradeName, acronym, slogan, primaryColor, secondaryColor, logoUrl, darkLogoUrl, updatedAt}` | | | |
| tableau de bord `periode.du/au`, `demandes.total/par_statut/bac_a_sable`, `taux.acceptation/refus`, `taux.retard.credits_en_cours/credits_en_retard/taux`, `montants.commandes/finance_debloque/apports/commissions/net_credite/credits_debloques`, `retours.nombre/montant/debit_marchand/commissions_rendues/en_cours` | `from/to`, `totalRequests/requestsByStatus/sandboxRequests`, `acceptanceRate/refusalRate`, `activeCredits/lateCredits/lateRate`, `orderAmount/financedDisbursed/downPayments/commissions/netCredited/creditsDisbursed`, `returnsCount/returnsAmount/returnsMerchantDebit/returnsCommissionsRefunded/returnsInProgress` | | | |
| annuaire `installation_id, installation, institution, nom, sigle, pays, url, api_externe, logo, cle_publique, modules, code_participant, mode_activation, etat, charte` | `id, installation, institution, name, acronym, country, mobileApiUrl, externalApiUrl, logo, installationPublicKey, modules, participantCode, activationMode, state, charter` | | | |

Paramètres d'entrée / input parameters : `amount` → `montant`, `product` → `produit`, `duration` → `duree`,
`orderReference` → `reference_commande`, `items` → `articles`, `returnUrl` → `url_retour`, `channels` → `canaux`,
`customer {identifier, lastName, firstName, phone, email}` → `client {identifiant, nom, prenom, telephone, email}`,
`reason` → `motif`, `status` → `statut`, `from`/`to` → `du`/`au`, `page`, `perPage` → `par_page`.
