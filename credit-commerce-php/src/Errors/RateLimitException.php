<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * TROP_DE_REQUETES (429): rate limit of the application or key. Wait getRetryAfter() seconds.
 */
class RateLimitException extends ApiException
{
    public const KIND = 'rate_limit';

    public function isRetryable(): bool
    {
        return true;
    }
}
