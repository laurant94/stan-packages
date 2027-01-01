<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Stan\CreditCommerce\Errors\CreditCommerceException;

/**
 * The webhook must be refused with HTTP 401 (api_externe.md section 15.9).
 */
final class WebhookVerificationException extends \RuntimeException implements CreditCommerceException
{
    public const KIND = 'webhook_verification';

    public const MISSING_HEADER = 'missing_header';
    public const INVALID_TIMESTAMP = 'invalid_timestamp';
    public const TIMESTAMP_OUT_OF_TOLERANCE = 'timestamp_out_of_tolerance';
    public const SIGNATURE_MISMATCH = 'signature_mismatch';
    public const INVALID_PAYLOAD = 'invalid_payload';
    public const EVENT_ID_MISMATCH = 'event_id_mismatch';

    public function __construct(public readonly string $reason, string $message)
    {
        parent::__construct($message);
    }

    public function kind(): string
    {
        return self::KIND;
    }
}
