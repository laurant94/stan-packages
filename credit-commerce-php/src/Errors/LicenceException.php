<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * MODULE_NON_AUTORISE or LICENCE_RESTREINTE (403): the licence of the IMF does not allow the operation.
 */
class LicenceException extends ApiException
{
    public const KIND = 'licence';
}
