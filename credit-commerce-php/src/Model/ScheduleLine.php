<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Line of an indicative offer schedule {numero, date, capital, interets, montant}.
 */
final class ScheduleLine
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly int $number,
        public readonly string $date,
        public readonly int|float $principal,
        public readonly int|float $interest,
        public readonly int|float $amount,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(Data::int($d, 'numero'), Data::str($d, 'date'), Data::num($d, 'capital'), Data::num($d, 'interets'), Data::num($d, 'montant'), $d);
    }
}
