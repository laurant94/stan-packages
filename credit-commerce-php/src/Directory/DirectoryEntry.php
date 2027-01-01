<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

use Stan\CreditCommerce\Support\Data;

/**
 * One IMF of the public directory (api_externe.md section 3.4). Null fields are omitted by the service.
 */
final class DirectoryEntry
{
    public const MODULE_CREDIT_COMMERCE = 'credit_commerce';

    /**
     * @param list<string> $modules unknown codes are kept: the list can grow
     * @param array<array-key, mixed>|null $charter
     * @param array<array-key, mixed> $raw
     */
    public function __construct(
        /** "<installation>:<institution id>", also the <imf> segment of client://achats/<imf>/… */
        public readonly string $id,
        public readonly ?string $installation,
        public readonly ?string $institution,
        public readonly string $name,
        public readonly ?string $acronym,
        public readonly ?string $country,
        /** Address of the MOBILE client API. Not the external API: use $externalApiUrl. */
        public readonly ?string $mobileApiUrl,
        /** api_externe (SIG 2.8.0): base address of the external API; null for an older SIG (ask the IMF). */
        public readonly ?string $externalApiUrl,
        public readonly ?string $logo,
        public readonly ?string $installationPublicKey,
        public readonly array $modules,
        public readonly ?string $participantCode,
        public readonly ?string $activationMode,
        /** actif | indisponible */
        public readonly ?string $state,
        public readonly ?array $charter,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'installation_id') ?? Data::nstr($d, 'institution') ?? '',
            Data::nstr($d, 'installation'),
            Data::nstr($d, 'institution'),
            Data::nstr($d, 'nom') ?? '',
            Data::nstr($d, 'sigle'),
            Data::nstr($d, 'pays'),
            Data::nstr($d, 'url'),
            Data::nstr($d, 'api_externe'),
            Data::nstr($d, 'logo'),
            Data::nstr($d, 'cle_publique'),
            Data::strings($d, 'modules'),
            Data::nstr($d, 'code_participant'),
            Data::nstr($d, 'mode_activation'),
            Data::nstr($d, 'etat'),
            Data::narr($d, 'charte'),
            $d,
        );
    }

    public function isActive(): bool
    {
        return $this->state === 'actif';
    }

    /**
     * The IMF announces the online purchase credit (hint only: the API answer remains the source of truth,
     * 403 REGLE_METIER module_desactive when closed).
     */
    public function offersCreditCommerce(): bool
    {
        return in_array(self::MODULE_CREDIT_COMMERCE, $this->modules, true);
    }
}
