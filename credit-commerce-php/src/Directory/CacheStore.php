<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

/**
 * Minimal cache used by DirectoryClient (the armored text is cached and re-verified at each load).
 */
interface CacheStore
{
    public function get(string $key): ?string;

    public function set(string $key, string $value, int $ttlSeconds): void;
}
