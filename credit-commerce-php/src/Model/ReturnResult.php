<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * Result of POST /commerce/demandes/{id}/retour: {demande, retour}, the Idempotency-Key used and the replay flag.
 */
final class ReturnResult
{
    public function __construct(
        public readonly CreditRequest $request,
        public readonly CreditReturn $return,
        public readonly string $idempotencyKey,
        public readonly bool $replayed,
    ) {
    }
}
