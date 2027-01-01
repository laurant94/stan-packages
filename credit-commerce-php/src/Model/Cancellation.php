<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Cancellation {le, motif}.
 */
final class Cancellation
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $at,
        public readonly ?string $reason,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'le'),
            Data::nstr($d, 'motif'),
            $d,
        );
    }
}
