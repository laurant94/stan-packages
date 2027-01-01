<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * IDEMPOTENCE_REQUISE (400): Idempotency-Key header missing or invalid.
 */
class IdempotencyRequiredException extends ApiException
{
    public const KIND = 'idempotency_required';
}
