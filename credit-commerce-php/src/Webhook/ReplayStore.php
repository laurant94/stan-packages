<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

/**
 * Store of processed X-Event-Id values (deduplication). Back it with a table with a unique index, Redis SET NX,
 * or a PSR-16 cache (Psr16ReplayStore).
 */
interface ReplayStore
{
    /**
     * Atomically records the event id. Returns true the first time, false when it was already recorded
     * (duplicate delivery or replay: answer 2xx without processing again).
     */
    public function claim(string $eventId, int $ttlSeconds): bool;
}
