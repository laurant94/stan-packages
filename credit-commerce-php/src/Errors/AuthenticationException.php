<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Key or application refused: CLE_MANQUANTE, CLE_INVALIDE, CLE_NON_AUTORISEE, CLE_DESACTIVEE, CLE_EXPIREE, APPLICATION_DESACTIVEE, APPLICATION_EXPIREE.
 */
class AuthenticationException extends ApiException
{
    public const KIND = 'authentication';
}
