<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Support;

use Stan\CreditCommerce\Errors\UnexpectedResponseException;

/**
 * Typed accessors for decoded JSON payloads. Missing or mistyped mandatory fields raise
 * UnexpectedResponseException; optional fields return null.
 *
 * @internal
 */
final class Data
{
    /** @param array<array-key, mixed> $d */
    public static function str(array $d, string $key): string
    {
        $v = $d[$key] ?? null;
        if (! is_string($v)) {
            throw new UnexpectedResponseException(sprintf('Field "%s" must be a string.', $key));
        }

        return $v;
    }

    /** @param array<array-key, mixed> $d */
    public static function nstr(array $d, string $key): ?string
    {
        $v = $d[$key] ?? null;

        return is_string($v) ? $v : (is_int($v) || is_float($v) ? (string) $v : null);
    }

    /** @param array<array-key, mixed> $d */
    public static function int(array $d, string $key): int
    {
        $v = $d[$key] ?? null;
        if (is_int($v)) {
            return $v;
        }
        if (is_float($v) && floor($v) === $v) {
            return (int) $v;
        }

        throw new UnexpectedResponseException(sprintf('Field "%s" must be an integer.', $key));
    }

    /** @param array<array-key, mixed> $d */
    public static function nint(array $d, string $key): ?int
    {
        return isset($d[$key]) ? self::int($d, $key) : null;
    }

    /** @param array<array-key, mixed> $d */
    public static function num(array $d, string $key): int|float
    {
        $v = $d[$key] ?? null;
        if (is_int($v) || is_float($v)) {
            return $v;
        }

        throw new UnexpectedResponseException(sprintf('Field "%s" must be a number.', $key));
    }

    /** @param array<array-key, mixed> $d */
    public static function nnum(array $d, string $key): int|float|null
    {
        return isset($d[$key]) ? self::num($d, $key) : null;
    }

    /** @param array<array-key, mixed> $d */
    public static function bool(array $d, string $key, bool $default = false): bool
    {
        $v = $d[$key] ?? null;

        return is_bool($v) ? $v : $default;
    }

    /**
     * @param array<array-key, mixed> $d
     * @return array<array-key, mixed>|null
     */
    public static function narr(array $d, string $key): ?array
    {
        $v = $d[$key] ?? null;

        return is_array($v) ? $v : null;
    }

    /**
     * @param array<array-key, mixed> $d
     * @return array<array-key, mixed>
     */
    public static function arr(array $d, string $key): array
    {
        return self::narr($d, $key) ?? [];
    }

    /**
     * Maps a list of objects with the given factory (non-array items are skipped).
     *
     * @template T
     * @param array<array-key, mixed> $d
     * @param callable(array<array-key, mixed>): T $factory
     * @return list<T>
     */
    public static function list(array $d, string $key, callable $factory): array
    {
        $out = [];
        foreach (self::arr($d, $key) as $item) {
            if (is_array($item)) {
                $out[] = $factory($item);
            }
        }

        return $out;
    }

    /**
     * @param array<array-key, mixed> $d
     * @return list<string>
     */
    public static function strings(array $d, string $key): array
    {
        return array_values(array_filter(self::arr($d, $key), 'is_string'));
    }
}
