<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Ordered item {libelle, quantite, prix_unitaire?, reference?}.
 */
final class Item
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $label,
        public readonly ?int $quantity = null,
        public readonly int|float|null $unitPrice = null,
        public readonly ?string $reference = null,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(Data::str($d, 'libelle'), Data::nint($d, 'quantite'), Data::nnum($d, 'prix_unitaire'), Data::nstr($d, 'reference'), $d);
    }

    /** @return array<string, mixed> API body of the item */
    public function toApi(): array
    {
        return array_filter([
            'libelle' => $this->label,
            'quantite' => $this->quantity,
            'prix_unitaire' => $this->unitPrice,
            'reference' => $this->reference,
        ], static fn ($v) => $v !== null);
    }
}
