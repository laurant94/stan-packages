<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Network error or timeout: no HTTP response was received. A create/cancel/return call can be replayed safely
 * with the same Idempotency-Key (getIdempotencyKey()).
 */
class TransportException extends \RuntimeException implements CreditCommerceException
{
    public const KIND = 'transport';

    public function __construct(string $message, private readonly ?string $idempotencyKey = null, ?\Throwable $previous = null)
    {
        parent::__construct($message, 0, $previous);
    }

    public function kind(): string
    {
        return self::KIND;
    }

    public function getIdempotencyKey(): ?string
    {
        return $this->idempotencyKey;
    }
}
