<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Invalid SDK usage detected locally, before any network call (bad base URL, bad Idempotency-Key format...).
 */
class ConfigurationException extends \InvalidArgumentException implements CreditCommerceException
{
    public const KIND = 'configuration';

    public function kind(): string
    {
        return self::KIND;
    }
}
