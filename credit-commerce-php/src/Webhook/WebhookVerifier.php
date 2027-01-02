<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Psr\Http\Message\ServerRequestInterface;
use Stan\CreditCommerce\Errors\ConfigurationException;

/**
 * Ready-to-use webhook verifier of ONE IMF: holds the secret(s), the tolerance and an optional replay store, so that
 * a controller only passes the raw body and the headers. Framework-free; the Laravel integration binds one
 * configured from config('credit-commerce.webhook_secret') and previous_webhook_secret.
 *
 *   $verifier = new WebhookVerifier([getenv('STAN_CC_WEBHOOK_SECRET'), getenv('STAN_CC_WEBHOOK_SECRET_PREVIOUS')], new PdoReplayStore($pdo));
 *   $event = $verifier->verify(file_get_contents('php://input'), getallheaders()); // WebhookVerificationException: 401
 *   if (! $verifier->claimOnce($event)) { http_response_code(204); exit; }         // duplicate or replay
 */
final class WebhookVerifier
{
    /** @var list<string> */
    private readonly array $secrets;

    /**
     * @param string|list<string|null> $secrets current secret first, then the previous one during a rotation; empty
     *                                          and null entries are ignored (e.g. an unset environment variable)
     * @throws ConfigurationException when no secret is left
     */
    public function __construct(
        string|array $secrets,
        private readonly ?ReplayStore $replayStore = null,
        private readonly int $tolerance = Webhook::DEFAULT_TOLERANCE,
        private readonly int $replayTtl = Webhook::DEFAULT_REPLAY_TTL,
    ) {
        $list = array_values(array_filter(is_string($secrets) ? [$secrets] : $secrets, static fn ($s): bool => is_string($s) && trim($s) !== ''));
        if ($list === []) {
            throw new ConfigurationException('No webhook secret configured (STAN_CC_WEBHOOK_SECRET).');
        }
        $this->secrets = array_map('trim', $list);
    }

    /**
     * @param array<array-key, string|array<array-key, string>> $headers
     * @throws WebhookVerificationException answer 401
     */
    public function verify(string $rawBody, array $headers, ?int $now = null): WebhookEvent
    {
        return Webhook::verify($rawBody, $headers, $this->secrets, $this->tolerance, $now);
    }

    /** @throws WebhookVerificationException answer 401 */
    public function verifyRequest(ServerRequestInterface $request, ?int $now = null): WebhookEvent
    {
        return Webhook::verifyRequest($request, $this->secrets, $this->tolerance, $now);
    }

    /**
     * True the first time the event id is seen, false for a duplicate delivery or a replay (answer 2xx).
     *
     * @throws ConfigurationException when no replay store was given
     */
    public function claimOnce(WebhookEvent $event): bool
    {
        if ($this->replayStore === null) {
            throw new ConfigurationException('No webhook replay store configured.');
        }

        return Webhook::claimOnce($event, $this->replayStore, $this->replayTtl);
    }

    public function hasReplayStore(): bool
    {
        return $this->replayStore !== null;
    }

    /** Number of configured secrets (never the secrets themselves). */
    public function secretCount(): int
    {
        return count($this->secrets);
    }

    /** @return array<string, mixed> */
    public function __debugInfo(): array
    {
        return ['secrets' => count($this->secrets).' (hidden)', 'tolerance' => $this->tolerance, 'replayStore' => $this->replayStore !== null ? $this->replayStore::class : null];
    }
}
