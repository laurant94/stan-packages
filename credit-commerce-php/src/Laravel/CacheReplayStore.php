<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Laravel;

use Illuminate\Contracts\Cache\Repository;
use Stan\CreditCommerce\Webhook\ReplayStore;

/**
 * Laravel replay store on Cache::add() (only loaded with Laravel). add() stores the key only when it is absent, in
 * one atomic operation on the redis, memcached, database and dynamodb cache stores (the array store is atomic in
 * one process only; the file store is not shared between servers). Choose the store with
 * config('credit-commerce.webhook_replay_cache') / STAN_CC_WEBHOOK_REPLAY_CACHE (null: default cache store).
 */
final class CacheReplayStore implements ReplayStore
{
    public function __construct(private readonly Repository $cache, private readonly string $prefix = 'stan_cc_event_')
    {
    }

    public function claim(string $eventId, int $ttlSeconds): bool
    {
        return (bool) $this->cache->add($this->prefix.hash('sha256', $eventId), 1, max(1, $ttlSeconds));
    }
}
