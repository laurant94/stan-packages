<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Brand charter of the IMF (GET /institution/charte): use it for a « Pay on credit with <IMF> » button.
 */
final class Charter
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $institution,
        public readonly ?string $tradeName,
        public readonly ?string $acronym,
        public readonly ?string $slogan,
        public readonly ?string $primaryColor,
        public readonly ?string $secondaryColor,
        public readonly ?string $logoUrl,
        public readonly ?string $darkLogoUrl,
        public readonly ?string $updatedAt,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'institution'),
            Data::nstr($d, 'nom_commercial'),
            Data::nstr($d, 'sigle'),
            Data::nstr($d, 'slogan'),
            Data::nstr($d, 'couleur_principale'),
            Data::nstr($d, 'couleur_secondaire'),
            Data::nstr($d, 'logo_url'),
            Data::nstr($d, 'logo_sombre_url'),
            Data::nstr($d, 'maj'),
            $d,
        );
    }
}
