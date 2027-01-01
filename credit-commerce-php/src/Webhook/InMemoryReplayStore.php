<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

/**
 * Process-local store: tests and long-running workers only (PHP-FPM forgets it after each request).
 */
final class InMemoryReplayStore implements ReplayStore
{
    /** @var array<string, int> event id => expiry timestamp */
    private array $seen = [];

    /** @param (\Closure(): int)|null $clock */
    public function __construct(private readonly ?\Closure $clock = null)
    {
    }

    public function claim(string $eventId, int $ttlSeconds): bool
    {
        $now = $this->clock !== null ? ($this->clock)() : time();
        foreach ($this->seen as $id => $expiry) {
            if ($expiry <= $now) {
                unset($this->seen[$id]);
            }
        }
        if (isset($this->seen[$eventId])) {
            return false;
        }
        $this->seen[$eventId] = $now + $ttlSeconds;

        return true;
    }
}
