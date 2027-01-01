<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Status;

/**
 * Status of a credit request (api_externe.md section 9). Values are the API values (never translated).
 */
enum RequestStatus: string
{
    case AwaitingCustomer = 'en_attente_client';
    case AwaitingMembership = 'en_attente_adhesion';
    case CustomerAgreed = 'accord_client';
    case UnderReview = 'en_etude';
    case Approved = 'approuvee';
    case Refused = 'refusee';
    case MembershipRefused = 'adhesion_refusee';
    case Disbursed = 'debloquee';
    case DisbursementFailed = 'echec_deblocage';
    case DeliveryAuthorized = 'livraison_autorisee';
    case Repaying = 'en_remboursement';
    case Settled = 'soldee';
    case Expired = 'expiree';
    case Cancelled = 'annulee';
    case ReturnRequested = 'retour_demande';
    case ReturnPending = 'retour_en_attente';
    case Returned = 'retournee';
    case PartiallyReturned = 'retour_partiel';

    /** No transition leaves this status: refusee, adhesion_refusee, expiree, annulee, retournee. */
    public function isFinal(): bool
    {
        return in_array($this, [self::Refused, self::MembershipRefused, self::Expired, self::Cancelled, self::Returned], true);
    }

    /** refusee or adhesion_refusee: offer another payment method, never comment on the refusal. */
    public function isRefused(): bool
    {
        return $this === self::Refused || $this === self::MembershipRefused;
    }

    /** Waiting for the customer or for the decision (no money moved yet). */
    public function isPending(): bool
    {
        return in_array($this, [self::AwaitingCustomer, self::AwaitingMembership, self::CustomerAgreed, self::UnderReview, self::Approved], true);
    }

    /** Cancellation allowed (POST .../annulation): before disbursement only (section 8.5). */
    public function canCancel(): bool
    {
        return in_array($this, [self::AwaitingCustomer, self::AwaitingMembership, self::CustomerAgreed, self::UnderReview, self::Approved, self::DisbursementFailed], true);
    }

    /** Return allowed by status (POST .../retour, section 8.6); the return period and amount are checked by the API. */
    public function canReturn(): bool
    {
        return in_array($this, [self::Disbursed, self::DeliveryAuthorized, self::Repaying, self::PartiallyReturned, self::Settled], true);
    }

    /** The credit was disbursed at some point (merchant credited), including the return statuses. */
    public function isDisbursed(): bool
    {
        return in_array($this, [self::Disbursed, self::DeliveryAuthorized, self::Repaying, self::Settled, self::ReturnRequested, self::ReturnPending, self::Returned, self::PartiallyReturned], true);
    }

    /** Webhook event emitted when the request enters this status, or null (section 9.1). */
    public function event(): ?string
    {
        return match ($this) {
            self::AwaitingCustomer => 'credit_commerce.demande.creee',
            self::CustomerAgreed => 'credit_commerce.demande.accord_client',
            self::UnderReview => 'credit_commerce.demande.en_etude',
            self::Approved => 'credit_commerce.demande.approuvee',
            self::Refused => 'credit_commerce.demande.refusee',
            self::Disbursed => 'credit_commerce.demande.debloquee',
            self::DisbursementFailed => 'credit_commerce.demande.echec_deblocage',
            self::DeliveryAuthorized => 'credit_commerce.demande.livraison_autorisee',
            self::Cancelled => 'credit_commerce.demande.annulee',
            self::Expired => 'credit_commerce.demande.expiree',
            default => null,
        };
    }

    /**
     * Suggested shop order state (section 15.4). Shipping depends on livraison.autorisee, never on the status alone.
     */
    public function shopState(bool $deliveryAuthorized): ShopOrderState
    {
        return match ($this) {
            self::AwaitingCustomer, self::AwaitingMembership, self::CustomerAgreed, self::UnderReview, self::Approved => ShopOrderState::PendingPayment,
            self::DisbursementFailed => ShopOrderState::OnHold,
            self::Disbursed, self::DeliveryAuthorized, self::Repaying, self::Settled => $deliveryAuthorized ? ShopOrderState::PaidReadyToShip : ShopOrderState::PaidHoldShipment,
            self::Refused, self::MembershipRefused => ShopOrderState::Failed,
            self::Expired => ShopOrderState::Expired,
            self::Cancelled => ShopOrderState::Cancelled,
            self::ReturnRequested, self::ReturnPending => ShopOrderState::RefundInProgress,
            self::PartiallyReturned => ShopOrderState::PartiallyRefunded,
            self::Returned => ShopOrderState::Refunded,
        };
    }

    /** Helper accepting a raw status string; unknown (future) statuses are treated as not final. */
    public static function isFinalValue(string $status): bool
    {
        return self::tryFrom($status)?->isFinal() ?? false;
    }
}
