<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Consent links {page, application}. They carry a secret token: never log them, send them only to the customer concerned.
 */
final class ConsentLinks
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $page,
        public readonly ?string $app,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'page'),
            Data::nstr($d, 'application'),
            $d,
        );
    }
}
