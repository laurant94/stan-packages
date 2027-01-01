<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Decision {mode, le, motif}. mode: automatique, circuit, client, adhesion; motif (refusal): non_eligible, refus_agence, refus_client, adhesion_refusee, else null. A compliance refusal is always non_eligible.
 */
final class Decision
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly ?string $mode,
        public readonly ?string $at,
        public readonly ?string $reason,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nstr($d, 'mode'),
            Data::nstr($d, 'le'),
            Data::nstr($d, 'motif'),
            $d,
        );
    }
}
