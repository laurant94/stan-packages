<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * GET /commerce/tableau-de-bord (api_externe.md section 13.1). Amounts are integers, rates have 2 decimals.
 */
final class Dashboard
{
    /**
     * @param array<string, int> $requestsByStatus current status => count (requests created in the period, sandbox excluded)
     * @param array<array-key, mixed> $raw
     */
    public function __construct(
        public readonly string $from,
        public readonly string $to,
        public readonly int $totalRequests,
        public readonly array $requestsByStatus,
        public readonly int $sandboxRequests,
        public readonly int|float|null $acceptanceRate,
        public readonly int|float|null $refusalRate,
        /** Late payment indicators, all null under 5 active credits (a rate would point at a customer). */
        public readonly ?int $activeCredits,
        public readonly ?int $lateCredits,
        public readonly int|float|null $lateRate,
        public readonly int|float $orderAmount,
        public readonly int|float $financedDisbursed,
        public readonly int|float $downPayments,
        public readonly int|float $commissions,
        public readonly int|float $netCredited,
        public readonly int $creditsDisbursed,
        public readonly int $returnsCount,
        public readonly int|float $returnsAmount,
        public readonly int|float $returnsMerchantDebit,
        public readonly int|float $returnsCommissionsRefunded,
        public readonly int $returnsInProgress,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        $period = Data::arr($d, 'periode');
        $requests = Data::arr($d, 'demandes');
        $rates = Data::arr($d, 'taux');
        $late = Data::arr($rates, 'retard');
        $amounts = Data::arr($d, 'montants');
        $returns = Data::arr($d, 'retours');
        $byStatus = [];
        foreach (Data::arr($requests, 'par_statut') as $status => $count) {
            $byStatus[(string) $status] = is_int($count) ? $count : 0;
        }

        return new self(
            Data::nstr($period, 'du') ?? '',
            Data::nstr($period, 'au') ?? '',
            Data::nint($requests, 'total') ?? 0,
            $byStatus,
            Data::nint($requests, 'bac_a_sable') ?? 0,
            Data::nnum($rates, 'acceptation'),
            Data::nnum($rates, 'refus'),
            Data::nint($late, 'credits_en_cours'),
            Data::nint($late, 'credits_en_retard'),
            Data::nnum($late, 'taux'),
            Data::nnum($amounts, 'commandes') ?? 0,
            Data::nnum($amounts, 'finance_debloque') ?? 0,
            Data::nnum($amounts, 'apports') ?? 0,
            Data::nnum($amounts, 'commissions') ?? 0,
            Data::nnum($amounts, 'net_credite') ?? 0,
            Data::nint($amounts, 'credits_debloques') ?? 0,
            Data::nint($returns, 'nombre') ?? 0,
            Data::nnum($returns, 'montant') ?? 0,
            Data::nnum($returns, 'debit_marchand') ?? 0,
            Data::nnum($returns, 'commissions_rendues') ?? 0,
            Data::nint($returns, 'en_cours') ?? 0,
            $d,
        );
    }
}
