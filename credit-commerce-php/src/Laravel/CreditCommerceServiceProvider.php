<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Laravel;

use Illuminate\Support\ServiceProvider;
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;

/**
 * Optional Laravel integration (auto-discovered). Only loaded when Laravel is installed: the SDK itself has no
 * Laravel dependency. Publish the config with: php artisan vendor:publish --tag=credit-commerce-config
 */
final class CreditCommerceServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../../config/credit-commerce.php', 'credit-commerce');

        $this->app->singleton(CreditCommerceClient::class, function ($app): CreditCommerceClient {
            /** @var array<string, mixed> $c */
            $c = $app['config']->get('credit-commerce');
            $logger = $app['log']->channel($c['log_channel'] ?? null);

            return new CreditCommerceClient(new ClientConfig(
                baseUrl: (string) ($c['base_url'] ?? ''),
                apiKey: (string) ($c['api_key'] ?? ''),
                timeout: (float) ($c['timeout'] ?? 15),
                maxRetries: (int) ($c['max_retries'] ?? 2),
                language: $c['language'] ?? null,
            ), logger: $logger);
        });
        $this->app->alias(CreditCommerceClient::class, 'stan.credit-commerce');
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->publishes([__DIR__.'/../../config/credit-commerce.php' => $this->app->configPath('credit-commerce.php')], 'credit-commerce-config');
        }
    }
}
