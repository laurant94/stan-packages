<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Status;

/**
 * Generic shop order state suggested for each request status (api_externe.md section 15.4). These are suggestions:
 * adapt them to your platform.
 */
enum ShopOrderState: string
{
    case PendingPayment = 'pending_payment';
    case OnHold = 'on_hold';
    case PaidHoldShipment = 'paid_hold_shipment';
    case PaidReadyToShip = 'paid_ready_to_ship';
    case Failed = 'failed';
    case Expired = 'expired';
    case Cancelled = 'cancelled';
    case RefundInProgress = 'refund_in_progress';
    case PartiallyRefunded = 'partially_refunded';
    case Refunded = 'refunded';

    /** WooCommerce order status, or null to keep the current one and record a note or a refund entry. */
    public function woocommerce(): ?string
    {
        return match ($this) {
            self::PendingPayment => 'pending',
            self::OnHold, self::PaidHoldShipment, self::RefundInProgress => 'on-hold',
            self::PaidReadyToShip => 'processing',
            self::Failed => 'failed',
            self::Expired, self::Cancelled => 'cancelled',
            self::PartiallyRefunded => null,
            self::Refunded => 'refunded',
        };
    }

    /** Usual PrestaShop state label (French), or null to keep the current one with an internal note. */
    public function prestashop(): ?string
    {
        return match ($this) {
            self::PendingPayment, self::OnHold => 'En attente de paiement',
            self::PaidHoldShipment => 'Paiement accepté',
            self::PaidReadyToShip => 'En cours de préparation',
            self::Failed => 'Erreur de paiement',
            self::Expired, self::Cancelled => 'Annulé',
            self::RefundInProgress => null,
            self::PartiallyRefunded => 'Remboursement partiel',
            self::Refunded => 'Remboursé',
        };
    }

    /** Shopify transaction / financial status, or null to keep the current one. */
    public function shopify(): ?string
    {
        return match ($this) {
            self::PendingPayment, self::OnHold => 'pending',
            self::PaidHoldShipment, self::PaidReadyToShip => 'paid',
            self::Failed => 'failed',
            self::Expired, self::Cancelled => 'voided',
            self::RefundInProgress => null,
            self::PartiallyRefunded => 'partially_refunded',
            self::Refunded => 'refunded',
        };
    }

    /** Recommended action for the shop. */
    public function action(): string
    {
        return match ($this) {
            self::PendingPayment => 'reserve_stock_and_wait',
            self::OnHold => 'do_not_ship_wait_or_cancel',
            self::PaidHoldShipment => 'do_not_ship',
            self::PaidReadyToShip => 'ship',
            self::Failed => 'offer_another_payment_method',
            self::Expired => 'release_stock',
            self::RefundInProgress => 'follow_up_fund_settlement_account',
            self::Cancelled, self::PartiallyRefunded, self::Refunded => 'none',
        };
    }
}
