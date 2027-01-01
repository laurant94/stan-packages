<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Disbursement failure {code} (api_externe.md section 9.4); a compliance failure is always non_eligible.
 */
final class Failure
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $code,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'code') ?? '',
            $d,
        );
    }
}
