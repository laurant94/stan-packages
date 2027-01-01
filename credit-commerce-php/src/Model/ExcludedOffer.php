<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Offer excluded from the simulation: {produit, motif} or {produit, duree, motif}.
 */
final class ExcludedOffer
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $product,
        public readonly ?int $duration,
        /** produit_non_ouvert, montant_trop_faible, montant_trop_eleve, plafond_marchand, duree_non_autorisee, taux_usure */
        public readonly string $reason,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(Data::nstr($d, 'produit') ?? '', Data::nint($d, 'duree'), Data::nstr($d, 'motif') ?? '', $d);
    }
}
