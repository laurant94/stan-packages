<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

/**
 * Webhook event types (api_externe.md section 11.4).
 */
final class EventType
{
    public const REQUEST_CREATED = 'credit_commerce.demande.creee';
    public const REQUEST_CUSTOMER_AGREED = 'credit_commerce.demande.accord_client';
    public const REQUEST_UNDER_REVIEW = 'credit_commerce.demande.en_etude';
    public const REQUEST_APPROVED = 'credit_commerce.demande.approuvee';
    public const REQUEST_REFUSED = 'credit_commerce.demande.refusee';
    public const REQUEST_DISBURSED = 'credit_commerce.demande.debloquee';
    public const REQUEST_DISBURSEMENT_FAILED = 'credit_commerce.demande.echec_deblocage';
    public const REQUEST_DELIVERY_AUTHORIZED = 'credit_commerce.demande.livraison_autorisee';
    public const REQUEST_CANCELLED = 'credit_commerce.demande.annulee';
    public const REQUEST_EXPIRED = 'credit_commerce.demande.expiree';
    public const MEMBERSHIP_CREATED = 'credit_commerce.adhesion.creee';
    public const MEMBERSHIP_VALIDATED = 'credit_commerce.adhesion.validee';
    public const MEMBERSHIP_REFUSED = 'credit_commerce.adhesion.refusee';
    public const RETURN_REQUESTED = 'credit_commerce.retour.demande';
    public const RETURN_PENDING = 'credit_commerce.retour.en_attente';
    public const RETURN_EXECUTED = 'credit_commerce.retour.effectue';
    public const RETURN_REJECTED = 'credit_commerce.retour.rejete';
    /** Shared by default by the IMF; never emitted in sandbox. */
    public const CREDIT_SETTLED = 'credit_commerce.credit.solde';
    /** Only if the IMF shares it; never emitted in sandbox. */
    public const INSTALMENT_PAID = 'credit_commerce.echeance.payee';
    /** Only if the IMF shares it; never emitted in sandbox. */
    public const INSTALMENT_LATE = 'credit_commerce.echeance.en_retard';

    public const ALL = [
        self::REQUEST_CREATED, self::REQUEST_CUSTOMER_AGREED, self::REQUEST_UNDER_REVIEW, self::REQUEST_APPROVED,
        self::REQUEST_REFUSED, self::REQUEST_DISBURSED, self::REQUEST_DISBURSEMENT_FAILED, self::REQUEST_DELIVERY_AUTHORIZED,
        self::REQUEST_CANCELLED, self::REQUEST_EXPIRED, self::MEMBERSHIP_CREATED, self::MEMBERSHIP_VALIDATED,
        self::MEMBERSHIP_REFUSED, self::RETURN_REQUESTED, self::RETURN_PENDING, self::RETURN_EXECUTED, self::RETURN_REJECTED,
        self::CREDIT_SETTLED, self::INSTALMENT_PAID, self::INSTALMENT_LATE,
    ];

    /** Events whose "demande" is only {id, reference_commande, statut}. */
    public const SHORT_REQUEST_EVENTS = [self::CREDIT_SETTLED, self::INSTALMENT_PAID, self::INSTALMENT_LATE];
}
