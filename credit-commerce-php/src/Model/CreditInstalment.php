<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Instalment of the credit schedule {numero, date, montant, reste_du?, reglee?}. remainingDue/paid only if the IMF shares the instalment events.
 */
final class CreditInstalment
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly int $number,
        public readonly string $date,
        public readonly int|float $amount,
        public readonly int|float|null $remainingDue,
        public readonly ?bool $paid,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::int($d, 'numero'),
            Data::str($d, 'date'),
            Data::num($d, 'montant'),
            Data::nnum($d, 'reste_du'),
            is_bool($d['reglee'] ?? null) ? $d['reglee'] : null,
            $d,
        );
    }
}
