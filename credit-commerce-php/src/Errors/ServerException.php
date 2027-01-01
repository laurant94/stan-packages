<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * ERREUR_INTERNE or any 5xx. Retry later with the same Idempotency-Key.
 */
class ServerException extends ApiException
{
    public const KIND = 'server';

    public function isRetryable(): bool
    {
        return in_array($this->getHttpStatus(), [500, 502, 503, 504], true);
    }
}
