<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Credit file created by the IMF {numero, echeancier: [{numero, date, montant}]}.
 */
final class Credit
{
    /**
     * @param list<CreditInstalment> $schedule
     * @param array<array-key, mixed> $raw
     */
    public function __construct(
        public readonly ?string $number,
        public readonly array $schedule,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(Data::nstr($d, 'numero'), Data::list($d, 'echeancier', [CreditInstalment::class, 'fromArray']), $d);
    }
}
