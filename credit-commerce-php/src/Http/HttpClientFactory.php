<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Http;

use Http\Discovery\Psr17FactoryDiscovery;
use Http\Discovery\Psr18ClientDiscovery;
use Psr\Http\Client\ClientInterface;
use Psr\Http\Message\RequestFactoryInterface;
use Psr\Http\Message\StreamFactoryInterface;

/**
 * Finds a PSR-18 client and PSR-17 factories. Guzzle (if installed) is created with the configured timeout;
 * otherwise php-http/discovery is used and the timeout is the one of the discovered client: pass your own
 * configured client in that case.
 *
 * @internal
 */
final class HttpClientFactory
{
    public static function client(float $timeout): ClientInterface
    {
        if (class_exists(\GuzzleHttp\Client::class)) {
            return new \GuzzleHttp\Client([
                'timeout' => $timeout,
                'connect_timeout' => min(5.0, $timeout),
                'http_errors' => false,
                'allow_redirects' => false,
            ]);
        }

        return Psr18ClientDiscovery::find();
    }

    public static function requestFactory(): RequestFactoryInterface
    {
        return Psr17FactoryDiscovery::findRequestFactory();
    }

    public static function streamFactory(): StreamFactoryInterface
    {
        return Psr17FactoryDiscovery::findStreamFactory();
    }
}
