<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Delivery {regle, autorisee, autorisee_le}. Ship only when authorized === true (section 9.3).
 */
final class Delivery
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $rule,
        public readonly bool $authorized,
        public readonly ?string $authorizedAt,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'regle'),
            Data::bool($d, 'autorisee'),
            Data::nstr($d, 'autorisee_le'),
            $d,
        );
    }
}
