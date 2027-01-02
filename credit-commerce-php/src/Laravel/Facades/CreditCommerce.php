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
 * Webhooks (0.1.1): verifyWebhook($request) and claimWebhookOnce($event) use the WebhookVerifier binding
 * (webhook_secret, previous_webhook_secret, webhook_tolerance, replay store).
 *
 * @see \Stan\CreditCommerce\CreditCommerceClient
 * @see \Stan\CreditCommerce\Webhook\WebhookVerifier
 */
final class CreditCommerce extends Facade
{
    /**
     * Verifies the webhook of the current request: raw body ($request->getContent()) and headers, with the configured
     * secret(s). Exclude the route from the CSRF check.
     *
     * @throws \Stan\CreditCommerce\Webhook\WebhookVerificationException answer 401
     * @throws \Stan\CreditCommerce\Errors\ConfigurationException no STAN_CC_WEBHOOK_SECRET
     */
    public static function verifyWebhook(\Illuminate\Http\Request $request): \Stan\CreditCommerce\Webhook\WebhookEvent
    {
        return self::webhooks()->verify($request->getContent(), $request->headers->all());
    }

    /**
     * Replay protection with the configured store (Cache::add by default): true the first time the event id is seen,
     * false for a duplicate or a replay (answer 2xx without processing again).
     *
     * @throws \Stan\CreditCommerce\Errors\ConfigurationException webhook_replay_store = none
     */
    public static function claimWebhookOnce(\Stan\CreditCommerce\Webhook\WebhookEvent $event): bool
    {
        return self::webhooks()->claimOnce($event);
    }

    /** The configured webhook verifier. */
    public static function webhooks(): \Stan\CreditCommerce\Webhook\WebhookVerifier
    {
        /** @var \Stan\CreditCommerce\Webhook\WebhookVerifier */
        return static::getFacadeApplication()->make(\Stan\CreditCommerce\Webhook\WebhookVerifier::class);
    }

    protected static function getFacadeAccessor(): string
    {
        return \Stan\CreditCommerce\CreditCommerceClient::class;
    }
}
