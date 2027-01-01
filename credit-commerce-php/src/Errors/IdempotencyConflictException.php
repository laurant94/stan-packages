<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * IDEMPOTENCE_CONFLIT (409): the Idempotency-Key was already used with another body. Use a new key for a new operation.
 */
class IdempotencyConflictException extends ApiException
{
    public const KIND = 'idempotency_conflict';
}
