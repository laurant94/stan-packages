<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * RESSOURCE_INTROUVABLE or ROUTE_INCONNUE (404).
 */
class NotFoundException extends ApiException
{
    public const KIND = 'not_found';
}
