<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

use Stan\CreditCommerce\Errors\CreditCommerceException;

/**
 * The directory could not be fetched or verified. Codes follow the licence verifier (SPEC section 2).
 */
final class DirectoryException extends \RuntimeException implements CreditCommerceException
{
    public const KIND = 'directory';

    public const FORMAT_INVALID = 'FORMAT_INVALIDE';
    public const FMT_UNKNOWN = 'FMT_INCONNU';
    public const ALG_UNSUPPORTED = 'ALG_NON_SUPPORTE';
    public const TYPE_UNEXPECTED = 'TYPE_INATTENDU';
    public const KID_UNKNOWN = 'KID_INCONNU';
    public const KID_REVOKED = 'KID_REVOQUE';
    public const SIGNATURE_INVALID = 'SIGNATURE_INVALIDE';
    public const CONTENT_INVALID = 'CONTENU_INVALIDE';
    public const EXPIRED = 'ANNUAIRE_PERIME';
    public const HTTP_ERROR = 'HTTP';

    public function __construct(public readonly string $reason, string $message, ?\Throwable $previous = null)
    {
        parent::__construct($message, 0, $previous);
    }

    public function kind(): string
    {
        return self::KIND;
    }
}
