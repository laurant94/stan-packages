<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * ACCES_BLOQUE (429 then 403): network security of the installation (black list or temporary automatic ban of
 * your IP). getRetryAfter() is null for a ban without end. Never retried automatically: retrying extends the ban.
 */
class AccessBlockedException extends ApiException
{
    public const KIND = 'access_blocked';
}
