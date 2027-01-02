<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Laravel;

use Illuminate\Support\ServiceProvider;
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Webhook\ReplayStore;
use Stan\CreditCommerce\Webhook\Webhook;
use Stan\CreditCommerce\Webhook\WebhookVerifier;

/**
 * Optional Laravel integration (auto-discovered). Only loaded when Laravel is installed: the SDK itself has no
 * Laravel dependency. Publish the config with: php artisan vendor:publish --tag=credit-commerce-config
 *
 * Bindings (all lazy singletons):
 * - CreditCommerceClient (alias "stan.credit-commerce", facade CreditCommerce)
 * - WebhookVerifier (alias "stan.credit-commerce.webhooks"): webhook_secret, then previous_webhook_secret (rotation),
 *   webhook_tolerance, and the replay store below; CreditCommerce::verifyWebhook($request) uses it
 * - ReplayStore (only if the application has not bound one): CacheReplayStore on Cache::add(), atomic on the redis,
 *   memcached, database and dynamodb cache stores; webhook_replay_store = "none" disables it
 *
 * Empty environment values (STAN_CC_LANGUAGE=, STAN_CC_LOG_CHANNEL=...) are treated as unset.
 */
final class CreditCommerceServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../../config/credit-commerce.php', 'credit-commerce');

        $this->app->singleton(CreditCommerceClient::class, function ($app): CreditCommerceClient {
            $c = self::config($app);
            $channel = self::str($c, 'log_channel');

            return new CreditCommerceClient(new ClientConfig(
                baseUrl: self::str($c, 'base_url') ?? '',
                apiKey: self::str($c, 'api_key') ?? '',
                timeout: self::num($c, 'timeout') ?? 15.0,
                maxRetries: (int) (self::num($c, 'max_retries') ?? 2),
                language: self::str($c, 'language'),
                maxRetryAfter: (int) (self::num($c, 'max_retry_after') ?? 60),
                retryBaseDelayMs: (int) (self::num($c, 'retry_base_delay_ms') ?? 1000),
                userAgentSuffix: self::str($c, 'user_agent_suffix'),
            ), logger: $app['log']->channel($channel));
        });
        $this->app->alias(CreditCommerceClient::class, 'stan.credit-commerce');

        $this->app->bindIf(ReplayStore::class, function ($app): ReplayStore {
            return new CacheReplayStore($app['cache']->store(self::str(self::config($app), 'webhook_replay_cache')));
        }, true);

        $this->app->singleton(WebhookVerifier::class, function ($app): WebhookVerifier {
            $c = self::config($app);
            $store = strtolower(self::str($c, 'webhook_replay_store') ?? 'cache');

            return new WebhookVerifier(
                [self::str($c, 'webhook_secret'), self::str($c, 'previous_webhook_secret')],
                in_array($store, ['none', 'null', 'false', 'off', '0'], true) ? null : $app->make(ReplayStore::class),
                (int) (self::num($c, 'webhook_tolerance') ?? Webhook::DEFAULT_TOLERANCE),
                (int) (self::num($c, 'webhook_replay_ttl') ?? Webhook::DEFAULT_REPLAY_TTL),
            );
        });
        $this->app->alias(WebhookVerifier::class, 'stan.credit-commerce.webhooks');
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->publishes([__DIR__.'/../../config/credit-commerce.php' => $this->app->configPath('credit-commerce.php')], 'credit-commerce-config');
        }
    }

    /** @return array<string, mixed> */
    private static function config(mixed $app): array
    {
        $c = $app['config']->get('credit-commerce');

        return is_array($c) ? $c : [];
    }

    /**
     * Trimmed string, or null when missing or empty (STAN_CC_LANGUAGE= gives "").
     *
     * @param array<string, mixed> $c
     */
    private static function str(array $c, string $key): ?string
    {
        $v = $c[$key] ?? null;
        if (! is_string($v) && ! is_int($v) && ! is_float($v)) {
            return null;
        }
        $v = trim((string) $v);

        return $v === '' ? null : $v;
    }

    /**
     * Number, or null when missing or empty (the default then applies).
     *
     * @param array<string, mixed> $c
     */
    private static function num(array $c, string $key): ?float
    {
        $v = $c[$key] ?? null;
        if (is_int($v) || is_float($v)) {
            return (float) $v;
        }

        return is_string($v) && is_numeric(trim($v)) ? (float) trim($v) : null;
    }
}
