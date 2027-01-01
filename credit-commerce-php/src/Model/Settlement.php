<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Line of GET /commerce/reglements (one disbursed request of the period).
 */
final class Settlement
{
    /**
     * @param list<SettlementReturn> $returns
     * @param array<array-key, mixed> $raw
     */
    public function __construct(
        public readonly string $requestId,
        public readonly ?string $orderReference,
        public readonly ?string $disbursedAt,
        public readonly int|float $downPaymentCredited,
        public readonly int|float $financedAmount,
        public readonly int|float $commission,
        public readonly int|float $netCredited,
        public readonly int|float $totalCredited,
        public readonly array $returns,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::str($d, 'demande'),
            Data::nstr($d, 'reference_commande'),
            Data::nstr($d, 'debloquee_le'),
            Data::num($d, 'apport_credite'),
            Data::num($d, 'montant_finance'),
            Data::num($d, 'commission'),
            Data::num($d, 'net_credite'),
            Data::num($d, 'total_credite'),
            Data::list($d, 'retours', [SettlementReturn::class, 'fromArray']),
            $d,
        );
    }
}
