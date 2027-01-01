<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Support;

/**
 * Shared fixtures of the monorepo (spec/fixtures), also used by the JS test suite.
 */
final class Fixtures
{
    public static function path(string $relative = ''): string
    {
        return dirname(__DIR__, 3).'/spec/fixtures/'.$relative;
    }

    /** @return array<string, mixed> */
    public static function json(string $relative): array
    {
        return json_decode((string) file_get_contents(self::path($relative)), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return list<string> */
    public static function files(string $dir): array
    {
        $files = glob(self::path($dir).'/*.json') ?: [];
        sort($files);

        return $files;
    }
}
