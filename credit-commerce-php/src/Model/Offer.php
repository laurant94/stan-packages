<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Credit offer (api_externe.md section 8.1). Show at least: financed amount, down payment, duration, schedule,
 * annual rate, TEG, fees, total cost, total due and total purchase amount (section 16.3).
 */
final class Offer
{
    /**
     * @param list<ScheduleLine> $schedule
     * @param array<array-key, mixed> $raw
     */
    public function __construct(
        public readonly Product $product,
        public readonly int $durationMonths,
        public readonly int $instalmentCount,
        public readonly ?string $periodicity,
        public readonly int|float $annualRate,
        /** Taux effectif global (%), null when not computed. */
        public readonly int|float|null $teg,
        public readonly int|float|null $usuryCap,
        public readonly bool $usuryCompliant,
        public readonly int|float $orderAmount,
        public readonly int|float $downPayment,
        public readonly int|float $downPaymentRate,
        public readonly int|float $financedAmount,
        public readonly int|float $fees,
        public readonly int|float $interest,
        public readonly int|float $totalCost,
        public readonly int|float $totalDue,
        public readonly int|float $totalPurchaseAmount,
        public readonly int|float $averageInstalment,
        public readonly array $schedule,
        /** Delivery rule: immediate, after_down_payment, after_first_installment, after_full_payment, after_manual_approval. */
        public readonly ?string $deliveryRule,
        public readonly array $raw = [],
    ) {
    }

    /** @param array<array-key, mixed> $d */
    public static function fromArray(array $d): self
    {
        return new self(
            Product::fromArray(Data::arr($d, 'produit')),
            Data::int($d, 'duree_mois'),
            Data::int($d, 'nombre_echeances'),
            Data::nstr($d, 'periodicite'),
            Data::num($d, 'taux_annuel'),
            Data::nnum($d, 'teg'),
            Data::nnum($d, 'plafond_usure'),
            Data::bool($d, 'conforme_usure', true),
            Data::num($d, 'montant_commande'),
            Data::num($d, 'apport'),
            Data::num($d, 'taux_apport'),
            Data::num($d, 'montant_finance'),
            Data::num($d, 'frais'),
            Data::num($d, 'interets'),
            Data::num($d, 'cout_total'),
            Data::num($d, 'montant_total_du'),
            Data::num($d, 'montant_total_achat'),
            Data::num($d, 'echeance_moyenne'),
            Data::list($d, 'echeancier', [ScheduleLine::class, 'fromArray']),
            Data::nstr($d, 'livraison'),
            $d,
        );
    }
}
