<?php

declare(strict_types=1);

namespace Stan\CreditCommerce;

use Stan\CreditCommerce\Errors\ConfigurationException;

/**
 * Configuration of one client = one IMF (api_externe.md section 2.3: address, key, webhook secrets are per IMF).
 *
 * There is no sandbox flag: the sandbox is a mode of the merchant record on the same address with the same key;
 * the responses carry bac_a_sable (see CreditRequest::$sandbox, OffersResult::$sandbox).
 */
final class ClientConfig
{
    public const LANGUAGES = ['fr', 'en', 'es', 'de', 'it'];

    public readonly string $baseUrl;

    /**
     * @param string $baseUrl   base address of the external API of the IMF, e.g. https://sig.imf.example/api/externe/v1
     *                          (directory field api_externe, or the address given by the IMF)
     * @param string $apiKey    application key (X-Api-Key). Server side only: never in a browser or a repository.
     * @param float  $timeout   seconds, for the auto-created HTTP client (doc: 10-15 s for creations, 5-10 s for reads)
     * @param int    $maxRetries automatic retries on network errors, 429 TROP_DE_REQUETES, 500/502/503/504
     *                          (every endpoint is retry-safe: reads, offers, and writes carrying an Idempotency-Key)
     * @param string|null $language Accept-Language: fr, en, es, de or it (translated error.message only)
     * @param int    $maxRetryAfter do not wait more than this number of seconds for a Retry-After; throw instead
     * @param bool   $allowInsecureHttp accept an http:// base URL (local tests only)
     */
    public function __construct(
        string $baseUrl,
        public readonly string $apiKey,
        public readonly float $timeout = 15.0,
        public readonly int $maxRetries = 2,
        public readonly ?string $language = null,
        public readonly int $maxRetryAfter = 60,
        public readonly int $retryBaseDelayMs = 1000,
        public readonly bool $allowInsecureHttp = false,
        public readonly ?string $userAgentSuffix = null,
    ) {
        $baseUrl = rtrim(trim($baseUrl), '/');
        $scheme = strtolower((string) parse_url($baseUrl, PHP_URL_SCHEME));
        if ($scheme !== 'https' && ! ($scheme === 'http' && $allowInsecureHttp)) {
            throw new ConfigurationException('The base URL must be an https:// address (e.g. https://sig.imf.example/api/externe/v1).');
        }
        if (trim($apiKey) === '') {
            throw new ConfigurationException('The API key (X-Api-Key) is required.');
        }
        if ($language !== null && ! in_array($language, self::LANGUAGES, true)) {
            throw new ConfigurationException('Language must be one of: '.implode(', ', self::LANGUAGES).'.');
        }
        if ($maxRetries < 0 || $timeout <= 0) {
            throw new ConfigurationException('maxRetries must be >= 0 and timeout > 0.');
        }
        $this->baseUrl = $baseUrl;
    }

    public function userAgent(): string
    {
        return Version::USER_AGENT.($this->userAgentSuffix !== null ? ' '.$this->userAgentSuffix : '');
    }

    /** Masked key for diagnostics (last 4 characters only). */
    public function maskedKey(): string
    {
        return '…'.substr($this->apiKey, -4);
    }

    /** @return array<string, mixed> */
    public function __debugInfo(): array
    {
        return ['baseUrl' => $this->baseUrl, 'apiKey' => $this->maskedKey(), 'timeout' => $this->timeout, 'maxRetries' => $this->maxRetries, 'language' => $this->language];
    }
}
