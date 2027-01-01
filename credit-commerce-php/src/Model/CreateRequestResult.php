<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Result of POST /commerce/demandes: the request, the Idempotency-Key used (store it on the payment attempt) and
 * whether the server replayed an existing creation (Idempotent-Replay: true, HTTP 200).
 */
final class CreateRequestResult
{
    public function __construct(
        public readonly CreditRequest $request,
        public readonly string $idempotencyKey,
        public readonly bool $replayed,
    ) {
    }
}
