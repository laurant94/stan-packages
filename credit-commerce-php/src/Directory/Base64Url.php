<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

/**
 * Base64url without padding (RFC 4648 section 5).
 *
 * @internal
 */
final class Base64Url
{
    public static function encode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }

    public static function decode(string $text): string
    {
        if (preg_match('/^[A-Za-z0-9_-]*$/', $text) !== 1 || strlen($text) % 4 === 1) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Invalid base64url segment.');
        }
        $decoded = base64_decode(strtr($text, '-_', '+/').str_repeat('=', (4 - strlen($text) % 4) % 4), true);
        if ($decoded === false) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Invalid base64url segment.');
        }

        return $decoded;
    }
}
