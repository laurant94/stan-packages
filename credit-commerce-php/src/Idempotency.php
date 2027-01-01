<?php

declare(strict_types=1);

namespace Stan\CreditCommerce;

use Stan\CreditCommerce\Errors\ConfigurationException;

/**
 * Idempotency-Key helpers: 8 to 100 characters among A-Z a-z 0-9 . _ : - (api_externe.md section 4.3).
 * One key per logical operation, stable across retries (e.g. "cmd-<order>-<attempt>" or a stored UUID v4).
 */
final class Idempotency
{
    public const PATTERN = '/^[A-Za-z0-9._:\-]{8,100}$/';

    /** Random UUID v4 (36 characters, valid key). */
    public static function generate(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0F) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3F) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }

    public static function isValid(string $key): bool
    {
        return preg_match(self::PATTERN, $key) === 1;
    }

    /** @throws ConfigurationException */
    public static function assertValid(string $key): string
    {
        if (! self::isValid($key)) {
            throw new ConfigurationException('Invalid Idempotency-Key: 8 to 100 characters among A-Z a-z 0-9 . _ : -');
        }

        return $key;
    }
}
