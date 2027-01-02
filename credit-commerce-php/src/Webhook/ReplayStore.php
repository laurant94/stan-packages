<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

/**
 * Store of processed X-Event-Id values (deduplication).
 *
 * claim() MUST be atomic: record the id and tell whether it was already there in ONE operation (unique key INSERT,
 * Redis SET NX, Memcached add, Laravel Cache::add). Provided: PdoReplayStore (atomic), Laravel CacheReplayStore
 * (atomic on redis / memcached / database / dynamodb cache stores), InMemoryReplayStore (one process only),
 * Psr16ReplayStore (NOT atomic: PSR-16 has no add).
 */
interface ReplayStore
{
    /**
     * Atomically records the event id. Returns true the first time, false when it was already recorded
     * (duplicate delivery or replay: answer 2xx without processing again).
     */
    public function claim(string $eventId, int $ttlSeconds): bool;
}
