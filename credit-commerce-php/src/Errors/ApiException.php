<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Error returned by the IMF external API: {"success": false, "error": {code, message, details?}}.
 *
 * Test getErrorCode() (stable, never translated); getMessage() is translated and must only be displayed or logged.
 */
class ApiException extends \RuntimeException implements CreditCommerceException
{
    public const KIND = 'api';

    /**
     * @param array<string, mixed> $details
     * @param array<string, string> $headers response headers (lower-case names)
     */
    public function __construct(
        string $message,
        private readonly int $httpStatus,
        private readonly string $errorCode,
        private readonly array $details = [],
        private readonly ?string $requestId = null,
        private readonly ?int $retryAfter = null,
        private readonly array $headers = [],
    ) {
        parent::__construct($message, $httpStatus);
    }

    /** Stable family of the error, identical in the PHP and JS SDKs (e.g. "validation", "rate_limit"). */
    public function kind(): string
    {
        return static::KIND;
    }

    public function getHttpStatus(): int
    {
        return $this->httpStatus;
    }

    /** error.code of the envelope, e.g. "REGLE_METIER", "MARCHAND_INACTIF". */
    public function getErrorCode(): string
    {
        return $this->errorCode;
    }

    /** @return array<string, mixed> error.details (empty when absent) */
    public function getDetails(): array
    {
        return $this->details;
    }

    /** Request id for support, when the server sends one (X-Request-Id or meta.request_id); the SIG API currently does not. */
    public function getRequestId(): ?string
    {
        return $this->requestId;
    }

    /** Seconds to wait before retrying (Retry-After header, or the delay given in details), when known. */
    public function getRetryAfter(): ?int
    {
        return $this->retryAfter;
    }

    /** @return array<string, string> */
    public function getHeaders(): array
    {
        return $this->headers;
    }

    /** True for errors that may succeed later with the same request (429 rate limit, 5xx). */
    public function isRetryable(): bool
    {
        return false;
    }
}
