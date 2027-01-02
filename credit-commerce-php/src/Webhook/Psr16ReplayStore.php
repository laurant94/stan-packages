<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Psr\SimpleCache\CacheInterface;

/**
 * Replay store on a PSR-16 cache (requires psr/simple-cache).
 *
 * NOT ATOMIC: PSR-16 has no "add if absent" operation, so claim() is a has() followed by a set(). Two deliveries of
 * the same event arriving at the same time (a retry racing the first attempt, several workers) can both get true
 * and be processed twice. Use it only when duplicates are harmless (processing idempotent by status, which is
 * required anyway) or when a single worker handles the webhooks. For a guarantee, use an atomic store:
 * PdoReplayStore (unique key INSERT), Stan\CreditCommerce\Laravel\CacheReplayStore (Cache::add on redis,
 * memcached, database...), or your own ReplayStore on Redis SET NX.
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
