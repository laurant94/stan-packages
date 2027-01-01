<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Psr\SimpleCache\CacheInterface;

/**
 * Replay store on a PSR-16 cache (requires psr/simple-cache). PSR-16 has no atomic "add": under heavy concurrency
 * prefer a unique index in your database; duplicates must anyway be harmless (processing idempotent by status).
 */
final class Psr16ReplayStore implements ReplayStore
{
    public function __construct(private readonly CacheInterface $cache, private readonly string $prefix = 'stan_cc_event_')
    {
    }

    public function claim(string $eventId, int $ttlSeconds): bool
    {
        $key = $this->prefix.hash('sha256', $eventId);
        if ($this->cache->has($key)) {
            return false;
        }
        $this->cache->set($key, 1, $ttlSeconds);

        return true;
    }
}
