<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * MARCHAND_INACTIF (403): no active merchant record (draft, re-validation after a sensitive change, suspension). Disable the payment method temporarily.
 */
class MerchantInactiveException extends ApiException
{
    public const KIND = 'merchant_inactive';
}
