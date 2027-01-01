<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * PERMISSION_REFUSEE (403): a scope is missing on the application (details.permission, details.manquant_pour).
 */
class PermissionException extends ApiException
{
    public const KIND = 'permission';
}
