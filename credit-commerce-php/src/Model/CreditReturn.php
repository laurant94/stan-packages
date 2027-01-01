<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Return (api_externe.md section 8.6). status: demande, en_attente, effectue, rejete, abandonne.
 */
final class CreditReturn
{
    /** @param array<array-key, mixed> $raw */
    public function __construct(
        public readonly string $id,
        public readonly ?string $type,
        public readonly int|float $amount,
        public readonly ?string $reason,
        public readonly string $status,
        public readonly ?string $origin,
        public readonly bool $validationRequired,
        public readonly int|float|null $merchantDebit,
        public readonly int|float|null $commissionRefunded,
        public readonly int|float|null $downPaymentRefundedToCustomer,
        public readonly ?string $createdAt,
        public readonly ?string $validatedAt,
        public readonly ?string $executedAt,
        public readonly ?string $rejectedAt,
        public readonly ?string $rejectionReason,
        public readonly ?string $retryUntil,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Data::str($d, 'id'),
            Data::nstr($d, 'type'),
            Data::num($d, 'montant'),
            Data::nstr($d, 'motif'),
            Data::nstr($d, 'statut') ?? '',
            Data::nstr($d, 'origine'),
            Data::bool($d, 'validation_requise'),
            Data::nnum($d, 'debit_marchand'),
            Data::nnum($d, 'commission_rendue'),
            Data::nnum($d, 'apport_rendu_au_client'),
            Data::nstr($d, 'cree_le'),
            Data::nstr($d, 'valide_le'),
            Data::nstr($d, 'effectue_le'),
            Data::nstr($d, 'rejete_le'),
            Data::nstr($d, 'motif_rejet'),
            Data::nstr($d, 'relance_jusqu_au'),
            $d,
        );
    }
}
