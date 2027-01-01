<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * The server answered with something that is not the documented JSON envelope (HTML error page, proxy, wrong URL).
 */
class UnexpectedResponseException extends \RuntimeException implements CreditCommerceException
{
    public const KIND = 'unexpected_response';

    public function __construct(string $message, private readonly ?int $httpStatus = null)
    {
        parent::__construct($message);
    }

    public function kind(): string
    {
        return self::KIND;
    }

    public function getHttpStatus(): ?int
    {
        return $this->httpStatus;
    }
}
