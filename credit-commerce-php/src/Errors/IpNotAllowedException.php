<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * IP_NON_AUTORISEE (403): the outgoing IP of your server is not in the allow list (details.ip, details.niveau).
 */
class IpNotAllowedException extends ApiException
{
    public const KIND = 'ip_not_allowed';
}
