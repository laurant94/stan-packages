<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * REGLE_METIER (403, 409 or 422): business refusal, reason in details.motif (api_externe.md section 7.4).
 */
class BusinessRuleException extends ApiException
{
    public const KIND = 'business_rule';

    public const MODULE_DISABLED = 'module_desactive';
    public const PRODUCT_NOT_ALLOWED = 'produit_non_autorise';
    public const PRODUCT_REQUIRED = 'produit_requis';
    public const PRODUCT_NOT_OPEN = 'produit_non_ouvert';
    public const AMOUNT_TOO_LOW = 'montant_trop_faible';
    public const AMOUNT_TOO_HIGH = 'montant_trop_eleve';
    public const MERCHANT_ORDER_CAP = 'plafond_marchand';
    public const DURATION_NOT_ALLOWED = 'duree_non_autorisee';
    public const USURY_RATE = 'taux_usure';
    public const OFFER_UNAVAILABLE = 'offre_indisponible';
    public const DAILY_CAP = 'plafond_journalier';
    public const MONTHLY_CAP = 'plafond_mensuel';
    public const CHANNEL_UNAVAILABLE = 'canal_indisponible';
    public const RETURN_URL_HTTPS = 'url_retour_https';
    public const CANCELLATION_IMPOSSIBLE = 'annulation_impossible';
    public const RETURN_IMPOSSIBLE = 'retour_impossible';
    public const RETURN_IN_PROGRESS = 'retour_en_cours';
    public const RETURN_AMOUNT_INVALID = 'montant_retour_invalide';
    public const RETURN_PERIOD_EXCEEDED = 'delai_retour_depasse';
    /** Neutral reason: the real cause (compliance) is never disclosed. Offer another payment method. */
    public const NOT_ELIGIBLE = 'non_eligible';

    /** details.motif, e.g. "annulation_impossible". */
    public function getReason(): ?string
    {
        $motif = $this->getDetails()['motif'] ?? null;

        return is_string($motif) ? $motif : null;
    }

    /** details.statut (current status) for annulation_impossible / retour_impossible / retour_en_cours. */
    public function getCurrentStatus(): ?string
    {
        $status = $this->getDetails()['statut'] ?? null;

        return is_string($status) ? $status : null;
    }
}
