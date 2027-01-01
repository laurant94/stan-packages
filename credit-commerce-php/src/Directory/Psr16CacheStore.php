<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

use Psr\SimpleCache\CacheInterface;

/**
 * CacheStore on a PSR-16 cache (requires psr/simple-cache), e.g. Laravel's Cache::store().
 */
final class Psr16CacheStore implements CacheStore
{
    public function __construct(private readonly CacheInterface $cache)
    {
    }

    public function get(string $key): ?string
    {
        $value = $this->cache->get($key);

        return is_string($value) ? $value : null;
    }

    public function set(string $key, string $value, int $ttlSeconds): void
    {
        $this->cache->set($key, $value, $ttlSeconds);
    }
}
