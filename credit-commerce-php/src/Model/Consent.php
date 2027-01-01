<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Customer consent {canal: "application" | "page", le}.
 */
final class Consent
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $channel,
        public readonly ?string $at,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'canal'),
            Data::nstr($d, 'le'),
            $d,
        );
    }
}
