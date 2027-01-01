<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Disbursement {le, montant_credite, commission}: creditedAmount = financed amount - commission, down payment NOT included (credited in addition).
 */
final class Disbursement
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $at,
        public readonly int|float $creditedAmount,
        public readonly int|float $commission,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'le'),
            Data::num($d, 'montant_credite'),
            Data::num($d, 'commission'),
            $d,
        );
    }
}
