<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Result of POST /commerce/offres.
 */
final class OffersResult
{
    /**
     * @param list<Offer> $offers
     * @param list<ExcludedOffer> $excluded
     * @param list<string> $channels consent channels opened by the IMF: application, page
     * @param array<array-key, mixed> $raw data of the response, unchanged (forward it to a browser widget)
     */
    public function __construct(
        public readonly array $offers,
        public readonly array $excluded,
        public readonly bool $sandbox,
        public readonly array $channels,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::list($d, 'offres', [Offer::class, 'fromArray']),
            Data::list($d, 'exclues', [ExcludedOffer::class, 'fromArray']),
            Data::bool($d, 'bac_a_sable'),
            Data::strings($d, 'canaux'),
            $d,
        );
    }

    /** Show the « pay on credit » option only when at least one offer exists (section 15.2). */
    public function hasOffers(): bool
    {
        return $this->offers !== [];
    }
}
