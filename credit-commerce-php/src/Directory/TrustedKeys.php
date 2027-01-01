<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

/**
 * Public keys trusted for the directory signature, by kid (Ed25519, 32 bytes, base64url).
 *
 * Key pinning: the licence service recommends embedding the trusted keys in your code rather than downloading
 * them at each run. The production key below was published by GET https://licencef.qctgroup.net/api/v1/keys.
 * When the publisher rotates its key, add the new kid here (or pass it in the configuration) before it is used.
 * Configuration-file keys (kid "cfg-…") are never accepted for the directory.
 */
final class TrustedKeys
{
    /** Current production key of the licence service (kid 2026-01). */
    public const PRODUCTION = [
        '2026-01' => 'PniwM9q_nyDgaZs0JYfbIiuZBHwVvUA0X_kpwf9tt3A',
    ];

    public static function isConfigKid(string $kid): bool
    {
        return preg_match('/(^|-)cfg-/', $kid) === 1;
    }
}
