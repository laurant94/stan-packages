<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Psr\Http\Message\ServerRequestInterface;
use Stan\CreditCommerce\Errors\ConfigurationException;

/**
 * Webhook verification (api_externe.md section 11.5):
 * X-Signature = "sha256=" + hex(HMAC-SHA256(secret, X-Timestamp + "." + raw body)), secret used as is ("whsec_..."),
 * constant-time comparison, timestamp tolerance of 5 minutes by default.
 *
 * Always pass the RAW body (php://input, $request->getContent() in Laravel), never a re-encoded JSON.
 *
 * Secret rotation: every $secret parameter also accepts a list of secrets (current first, then the previous one).
 * The signature is accepted when it matches any of them; each candidate is compared in constant time.
 */
final class Webhook
{
    public const DEFAULT_TOLERANCE = 300;

    /** Keep processed event ids long enough to cover the retries (1 min ... 24 h) and manual replays. */
    public const DEFAULT_REPLAY_TTL = 7 * 24 * 3600;

    /**
     * Verifies the signature and returns the parsed event.
     *
     * @param array<array-key, string|array<array-key, string>> $headers any case; $_SERVER-style names (HTTP_X_SIGNATURE) are accepted
     * @param string|list<string> $secret the whsec_... secret, or a list during a rotation (current first, then previous)
     * @throws WebhookVerificationException answer 401
     * @throws ConfigurationException empty list of secrets
     */
    public static function verify(string $rawBody, array $headers, string|array $secret, int $tolerance = self::DEFAULT_TOLERANCE, ?int $now = null): WebhookEvent
    {
        $h = self::normalizeHeaders($headers);
        $signature = trim($h['x-signature'] ?? '');
        $timestamp = trim($h['x-timestamp'] ?? '');
        if ($signature === '' || $timestamp === '') {
            throw new WebhookVerificationException(WebhookVerificationException::MISSING_HEADER, 'Missing X-Signature or X-Timestamp header.');
        }
        self::verifySignature($rawBody, $timestamp, $signature, $secret, $tolerance, $now);

        try {
            $payload = json_decode($rawBody, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            $payload = null;
        }
        if (! is_array($payload) || ! is_string($payload['id'] ?? null) || ! is_string($payload['type'] ?? null)) {
            throw new WebhookVerificationException(WebhookVerificationException::INVALID_PAYLOAD, 'The webhook body is not a valid event.');
        }
        $eventId = trim($h['x-event-id'] ?? '');
        if ($eventId !== '' && ! hash_equals($payload['id'], $eventId)) {
            throw new WebhookVerificationException(WebhookVerificationException::EVENT_ID_MISMATCH, 'X-Event-Id differs from the id of the body.');
        }
        $attempt = (int) ($h['x-delivery-attempt'] ?? '1');

        return WebhookEvent::fromArray($payload, max(1, $attempt));
    }

    /**
     * Verifies a PSR-7 server request (rewinds the body stream).
     *
     * @param string|list<string> $secret
     * @throws WebhookVerificationException
     */
    public static function verifyRequest(ServerRequestInterface $request, string|array $secret, int $tolerance = self::DEFAULT_TOLERANCE, ?int $now = null): WebhookEvent
    {
        $stream = $request->getBody();
        if ($stream->isSeekable()) {
            $stream->rewind();
        }
        $body = (string) $stream;

        return self::verify($body, $request->getHeaders(), $secret, $tolerance, $now);
    }

    /**
     * Low-level check of the signature only.
     *
     * @param string|list<string> $secret
     * @throws WebhookVerificationException
     */
    public static function verifySignature(string $rawBody, string $timestamp, string $signature, string|array $secret, int $tolerance = self::DEFAULT_TOLERANCE, ?int $now = null): void
    {
        if (preg_match('/^\d{1,12}$/', $timestamp) !== 1) {
            throw new WebhookVerificationException(WebhookVerificationException::INVALID_TIMESTAMP, 'X-Timestamp is not a Unix timestamp.');
        }
        if (abs(($now ?? time()) - (int) $timestamp) > $tolerance) {
            throw new WebhookVerificationException(WebhookVerificationException::TIMESTAMP_OUT_OF_TOLERANCE, 'X-Timestamp is outside the tolerance: check the clock (NTP).');
        }
        $given = trim($signature);
        $matched = false;
        foreach (self::secrets($secret) as $candidate) {
            if (hash_equals(self::sign($candidate, (int) $timestamp, $rawBody), $given)) {
                $matched = true;
            }
        }
        if (! $matched) {
            throw new WebhookVerificationException(WebhookVerificationException::SIGNATURE_MISMATCH, 'Invalid webhook signature.');
        }
    }

    /** Computes the X-Signature value (useful to test your endpoint). */
    public static function sign(string $secret, int $timestamp, string $rawBody): string
    {
        return 'sha256='.hash_hmac('sha256', $timestamp.'.'.$rawBody, $secret);
    }

    /**
     * Replay protection: true the first time an event id is seen, false for a duplicate or a replay.
     * Only as safe as the store's claim(): prefer an atomic store (PdoReplayStore, Laravel CacheReplayStore).
     */
    public static function claimOnce(WebhookEvent $event, ReplayStore $store, int $ttlSeconds = self::DEFAULT_REPLAY_TTL): bool
    {
        return $store->claim($event->id, $ttlSeconds);
    }

    /**
     * Normalized list of candidate secrets: a string is used as is (0.1.0 behaviour); in a list, empty entries are
     * ignored and an empty list is a configuration error (never a silent accept).
     *
     * @param string|array<array-key, mixed> $secret
     * @return list<string>
     * @throws ConfigurationException
     */
    private static function secrets(string|array $secret): array
    {
        if (is_string($secret)) {
            return [$secret];
        }
        $list = array_values(array_filter($secret, static fn ($s): bool => is_string($s) && $s !== ''));
        if ($list === []) {
            throw new ConfigurationException('No webhook secret configured.');
        }

        return $list;
    }

    /**
     * @param array<array-key, mixed> $headers
     * @return array<string, string>
     */
    private static function normalizeHeaders(array $headers): array
    {
        $out = [];
        foreach ($headers as $name => $value) {
            $name = strtolower((string) $name);
            if (str_starts_with($name, 'http_')) {
                $name = str_replace('_', '-', substr($name, 5));
            }
            if (is_array($value)) {
                $value = reset($value);
            }
            if (is_string($value) || is_int($value)) {
                $out[$name] = (string) $value;
            }
        }

        return $out;
    }
}
