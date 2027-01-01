<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Stan\CreditCommerce\Support\Data;

/**
 * "echeance" of the echeance.payee / echeance.en_retard events. Repayment behaviour is personal data: process it
 * with the same rigour as any personal data (purpose, retention, restricted access).
 */
final class Instalment
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly int $number,
        public readonly ?string $date,
        public readonly int|float|null $amount,
        /** reglee | en_retard */
        public readonly ?string $status,
        public readonly ?string $paidAt,
        public readonly ?bool $late,
        public readonly int|float|null $remainingDue,
        public readonly ?int $daysLate,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::nint($d, 'numero') ?? 0,
            Data::nstr($d, 'date'),
            Data::nnum($d, 'montant'),
            Data::nstr($d, 'statut'),
            Data::nstr($d, 'reglee_le'),
            is_bool($d['en_retard'] ?? null) ? $d['en_retard'] : null,
            Data::nnum($d, 'reste_du'),
            Data::nint($d, 'jours_de_retard'),
            $d,
        );
    }
}
