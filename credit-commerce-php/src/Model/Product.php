<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Credit product {code, nom}.
 */
final class Product
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $code,
        public readonly ?string $name,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(Data::str($d, 'code'), Data::nstr($d, 'nom'), $d);
    }
}
