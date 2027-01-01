<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

final class InMemoryCacheStore implements CacheStore
{
    /** @var array<string, array{0: string, 1: int}> */
    private array $items = [];

    /** @param (\Closure(): int)|null $clock */
    public function __construct(private readonly ?\Closure $clock = null)
    {
    }

    public function get(string $key): ?string
    {
        $item = $this->items[$key] ?? null;
        if ($item === null || $item[1] <= $this->now()) {
            unset($this->items[$key]);

            return null;
        }

        return $item[0];
    }

    public function set(string $key, string $value, int $ttlSeconds): void
    {
        $this->items[$key] = [$value, $this->now() + $ttlSeconds];
    }

    private function now(): int
    {
        return $this->clock !== null ? ($this->clock)() : time();
    }
}
