<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Online membership {statut: en_attente_validation | validee | refusee, validation: automatique | manuelle, creee_le, validee_le, refusee_le}. Never contains the data typed by the customer.
 */
final class Membership
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $status,
        public readonly ?string $validation,
        public readonly ?string $createdAt,
        public readonly ?string $validatedAt,
        public readonly ?string $refusedAt,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'statut'),
            Data::nstr($d, 'validation'),
            Data::nstr($d, 'creee_le'),
            Data::nstr($d, 'validee_le'),
            Data::nstr($d, 'refusee_le'),
            $d,
        );
    }
}
