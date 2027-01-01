<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Return executed, in a settlement line {id, effectue_le, debit, commission_rendue}.
 */
final class SettlementReturn
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $id,
        public readonly ?string $executedAt,
        public readonly int|float $debit,
        public readonly int|float|null $commissionRefunded,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::str($d, 'id'),
            Data::nstr($d, 'effectue_le'),
            Data::num($d, 'debit'),
            Data::nnum($d, 'commission_rendue'),
            $d,
        );
    }
}
