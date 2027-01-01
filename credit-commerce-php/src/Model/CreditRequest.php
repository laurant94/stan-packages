<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;
use Stan\CreditCommerce\Status\RequestStatus;
use Stan\CreditCommerce\Status\ShopOrderState;

/**
 * Credit request (« demande », api_externe.md section 8.3). Contains no personal data of the customer.
 */
final class CreditRequest
{
    /**
     * @param list<Item> $items
     * @param list<string> $channels
     * @param list<CreditReturn> $returns
     * @param array<array-key, mixed> $raw object of the response, unchanged
     */
    public function __construct(
        public readonly string $id,
        public readonly string $orderReference,
        /** Raw status string (see RequestStatus); unknown future values are kept as is. */
        public readonly string $status,
        public readonly bool $sandbox,
        public readonly int|float $orderAmount,
        public readonly int|float $downPayment,
        public readonly int|float $financedAmount,
        public readonly int $durationMonths,
        public readonly ?Product $product,
        public readonly array $items,
        public readonly ?Offer $offer,
        public readonly array $channels,
        public readonly ?string $createdAt,
        public readonly ?string $expiresAt,
        public readonly ?Consent $consent,
        public readonly ?Decision $decision,
        public readonly ?Disbursement $disbursement,
        public readonly ?Failure $failure,
        public readonly Delivery $delivery,
        public readonly ?Credit $credit,
        public readonly ?Cancellation $cancellation,
        public readonly ?Membership $membership,
        public readonly int|float $returnedAmount,
        public readonly array $returns,
        /** Only while the status is en_attente_client (create and get); null in lists and webhooks. */
        public readonly ?ConsentLinks $links,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        $obj = static fn (string $key, callable $factory) => is_array($d[$key] ?? null) ? $factory($d[$key]) : null;

        return new self(
            Data::str($d, 'id'),
            Data::nstr($d, 'reference_commande') ?? '',
            Data::str($d, 'statut'),
            Data::bool($d, 'bac_a_sable'),
            Data::nnum($d, 'montant_commande') ?? 0,
            Data::nnum($d, 'apport') ?? 0,
            Data::nnum($d, 'montant_finance') ?? 0,
            Data::nint($d, 'duree_mois') ?? 0,
            $obj('produit', [Product::class, 'fromArray']),
            Data::list($d, 'articles', [Item::class, 'fromArray']),
            $obj('offre', [Offer::class, 'fromArray']),
            Data::strings($d, 'canaux'),
            Data::nstr($d, 'cree_le'),
            Data::nstr($d, 'expire_le'),
            $obj('consentement', [Consent::class, 'fromArray']),
            $obj('decision', [Decision::class, 'fromArray']),
            $obj('deblocage', [Disbursement::class, 'fromArray']),
            $obj('echec', [Failure::class, 'fromArray']),
            Delivery::fromArray(Data::arr($d, 'livraison')),
            $obj('credit', [Credit::class, 'fromArray']),
            $obj('annulation', [Cancellation::class, 'fromArray']),
            $obj('adhesion', [Membership::class, 'fromArray']),
            Data::nnum($d, 'montant_retourne') ?? 0,
            Data::list($d, 'retours', [CreditReturn::class, 'fromArray']),
            $obj('liens', [ConsentLinks::class, 'fromArray']),
            $d,
        );
    }

    /** Typed status, or null for a status unknown to this SDK version. */
    public function statusEnum(): ?RequestStatus
    {
        return RequestStatus::tryFrom($this->status);
    }

    public function isFinal(): bool
    {
        return $this->statusEnum()?->isFinal() ?? false;
    }

    public function isRefused(): bool
    {
        return $this->statusEnum()?->isRefused() ?? false;
    }

    public function isPending(): bool
    {
        return $this->statusEnum()?->isPending() ?? false;
    }

    public function canCancel(): bool
    {
        return $this->statusEnum()?->canCancel() ?? false;
    }

    public function canReturn(): bool
    {
        return $this->statusEnum()?->canReturn() ?? false;
    }

    /**
     * Delivery criterion to program: livraison.autorisee === true, never the status (section 9.3).
     */
    public function canDeliver(): bool
    {
        return $this->delivery->authorized === true;
    }

    /** Suggested shop order state (section 15.4), null for an unknown status. */
    public function shopState(): ?ShopOrderState
    {
        return $this->statusEnum()?->shopState($this->canDeliver());
    }

    /**
     * Checks that a re-read request matches the shop order (section 15.9): same order reference and, when given,
     * same order amount. Use it after the return to url_retour, whose parameters are not signed.
     */
    public function matchesOrder(string $orderReference, int|float|null $orderAmount = null): bool
    {
        if (! hash_equals($this->orderReference, $orderReference)) {
            return false;
        }

        return $orderAmount === null || (float) $orderAmount === (float) $this->orderAmount;
    }
}
