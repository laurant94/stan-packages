<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Errors;

/**
 * Marker implemented by every exception thrown by this SDK. Catch it; do not implement it in your own code.
 *
 * Every SDK exception has a kind() method (stable category shared with the Node SDK: "validation", "transport",
 * "webhook_verification", "directory"...). It is declared below as a PHPDoc method only: adding an abstract method to
 * a published interface would break a third-party class implementing it, which a patch release must not do. It will
 * become a real interface method in the next minor version (0.2.0).
 *
 * @method string kind() stable error category, identical to the kind of the Node SDK
 */
interface CreditCommerceException extends \Throwable
{
}
