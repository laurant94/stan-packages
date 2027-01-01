<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Short request reference {id, reference_commande, statut} carried by the credit.solde and echeance.* webhooks.
 */
final class RequestRef
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $id,
        public readonly ?string $orderReference,
        public readonly string $status,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::str($d, 'id'),
            Data::nstr($d, 'reference_commande'),
            Data::nstr($d, 'statut') ?? '',
            $d,
        );
    }
}
