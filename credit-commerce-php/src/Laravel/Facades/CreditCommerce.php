<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Laravel\Facades;

use Illuminate\Support\Facades\Facade;

/**
 * @method static \Stan\CreditCommerce\Model\OffersResult getOffers(int|float $amount, ?string $product = null, ?int $duration = null)
 * @method static \Stan\CreditCommerce\Model\CreateRequestResult createRequest(string $orderReference, int|float $amount, int $duration, array $items, string $returnUrl, ?string $product = null, ?array $channels = null, ?\Stan\CreditCommerce\Model\Customer $customer = null, ?string $idempotencyKey = null)
 * @method static \Stan\CreditCommerce\Model\CreditRequest getRequest(string $requestId)
 * @method static \Stan\CreditCommerce\Model\Page listRequests(string|\Stan\CreditCommerce\Status\RequestStatus|null $status = null, ?string $orderReference = null, ?string $from = null, ?string $to = null, ?int $page = null, ?int $perPage = null)
 * @method static \Generator iterateRequests(string|\Stan\CreditCommerce\Status\RequestStatus|null $status = null, ?string $orderReference = null, ?string $from = null, ?string $to = null, int $perPage = 100)
 * @method static \Stan\CreditCommerce\Model\CreditRequest cancelRequest(string $requestId, ?string $reason = null, ?string $idempotencyKey = null)
 * @method static \Stan\CreditCommerce\Model\ReturnResult createReturn(string $requestId, string $reason, int|float|null $amount = null, ?string $idempotencyKey = null)
 * @method static \Stan\CreditCommerce\Model\Dashboard getDashboard(?string $from = null, ?string $to = null)
 * @method static \Stan\CreditCommerce\Model\Page listSettlements(?string $from = null, ?string $to = null, ?int $page = null, ?int $perPage = null)
 * @method static \Generator iterateSettlements(?string $from = null, ?string $to = null, int $perPage = 100)
 * @method static \Stan\CreditCommerce\Model\Charter getCharter()
 *
 * @see \Stan\CreditCommerce\CreditCommerceClient
 */
final class CreditCommerce extends Facade
{
    protected static function getFacadeAccessor(): string
    {
        return \Stan\CreditCommerce\CreditCommerceClient::class;
    }
}
