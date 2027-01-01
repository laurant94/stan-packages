<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Http;

use Psr\Http\Client\ClientExceptionInterface;
use Psr\Http\Client\ClientInterface;
use Psr\Http\Message\RequestFactoryInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\StreamFactoryInterface;
use Psr\Log\LoggerInterface;
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\Errors\AccessBlockedException;
use Stan\CreditCommerce\Errors\ApiException;
use Stan\CreditCommerce\Errors\ErrorFactory;
use Stan\CreditCommerce\Errors\RateLimitException;
use Stan\CreditCommerce\Errors\TransportException;
use Stan\CreditCommerce\Errors\UnexpectedResponseException;

/**
 * Sends the requests, decodes the envelope, maps errors and retries what is safe to retry.
 *
 * Logs (PSR-3, level info/warning) contain only: method, path, HTTP status, duration, attempt, error.code,
 * details.motif. Never the key, bodies, consent links or customer data (api_externe.md section 15.8).
 *
 * @internal
 */
final class Transport
{
    /** @var callable(int): void */
    private $sleeper;

    /** @param (callable(int): void)|null $sleeper receives milliseconds (tests) */
    public function __construct(
        private readonly ClientConfig $config,
        private readonly ClientInterface $http,
        private readonly RequestFactoryInterface $requests,
        private readonly StreamFactoryInterface $streams,
        private readonly ?LoggerInterface $logger = null,
        ?callable $sleeper = null,
    ) {
        $this->sleeper = $sleeper ?? static function (int $ms): void {
            usleep($ms * 1000);
        };
    }

    /**
     * @param array<string, scalar|null> $query
     * @param array<string, mixed>|null $body
     */
    public function send(string $method, string $path, array $query = [], ?array $body = null, ?string $idempotencyKey = null): ApiResponse
    {
        $query = array_filter($query, static fn ($v) => $v !== null && $v !== '');
        $url = $this->config->baseUrl.$path.($query !== [] ? '?'.http_build_query($query, '', '&', PHP_QUERY_RFC3986) : '');
        $attempt = 0;

        while (true) {
            $attempt++;
            $request = $this->requests->createRequest($method, $url)
                ->withHeader('X-Api-Key', $this->config->apiKey)
                ->withHeader('Accept', 'application/json')
                ->withHeader('User-Agent', $this->config->userAgent());
            if ($this->config->language !== null) {
                $request = $request->withHeader('Accept-Language', $this->config->language);
            }
            if ($idempotencyKey !== null) {
                $request = $request->withHeader('Idempotency-Key', $idempotencyKey);
            }
            if ($body !== null) {
                $json = json_encode($body === [] ? new \stdClass() : $body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
                $request = $request->withHeader('Content-Type', 'application/json')->withBody($this->streams->createStream($json));
            }

            $started = microtime(true);
            try {
                $response = $this->http->sendRequest($request);
            } catch (ClientExceptionInterface $e) {
                $this->log('warning', $method, $path, null, $started, $attempt, 'NETWORK');
                if ($attempt <= $this->config->maxRetries) {
                    ($this->sleeper)($this->backoff($attempt));
                    continue;
                }
                throw new TransportException('Network error while calling the IMF API: '.$e->getMessage(), $idempotencyKey, $e);
            }

            try {
                $result = $this->decode($response);
                $this->log('info', $method, $path, $result->status, $started, $attempt);

                return $result;
            } catch (ApiException $e) {
                $motif = $e->getDetails()['motif'] ?? null;
                $this->log('warning', $method, $path, $e->getHttpStatus(), $started, $attempt, $e->getErrorCode(), is_string($motif) ? $motif : null);
                $wait = $this->retryDelay($e, $attempt);
                if ($wait === null) {
                    throw $e;
                }
                ($this->sleeper)($wait);
            }
        }
    }

    /** Milliseconds to wait before retrying, or null when the error must be thrown. */
    private function retryDelay(ApiException $e, int $attempt): ?int
    {
        if ($attempt > $this->config->maxRetries || $e instanceof AccessBlockedException || ! $e->isRetryable()) {
            return null;
        }
        if ($e instanceof RateLimitException) {
            $after = $e->getRetryAfter() ?? 1;

            return $after <= $this->config->maxRetryAfter ? $after * 1000 : null;
        }

        return $this->backoff($attempt);
    }

    /** Exponential backoff: base, 2 x base, 4 x base... capped at 8 x base. */
    private function backoff(int $attempt): int
    {
        return $this->config->retryBaseDelayMs * (2 ** min($attempt - 1, 3));
    }

    private function decode(ResponseInterface $response): ApiResponse
    {
        $status = $response->getStatusCode();
        $headers = [];
        foreach ($response->getHeaders() as $name => $values) {
            $headers[strtolower((string) $name)] = implode(', ', $values);
        }
        $raw = (string) $response->getBody();
        $body = null;
        if ($raw !== '') {
            try {
                $body = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                $body = null;
            }
        }

        if (! is_array($body)) {
            if ($status >= 400) {
                throw ErrorFactory::fromResponse($status, $headers, null);
            }
            throw new UnexpectedResponseException(sprintf('Unexpected non-JSON response (HTTP %d): check the base URL.', $status), $status);
        }
        if ($status >= 400 || ($body['success'] ?? null) === false) {
            throw ErrorFactory::fromResponse($status, $headers, $body);
        }
        if ($status < 200 || $status >= 300 || ! array_key_exists('data', $body)) {
            throw new UnexpectedResponseException(sprintf('Unexpected response (HTTP %d): missing data.', $status), $status);
        }

        return new ApiResponse($status, $headers, $body['data'], is_array($body['meta'] ?? null) ? $body['meta'] : []);
    }

    private function log(string $level, string $method, string $path, ?int $status, float $started, int $attempt, ?string $code = null, ?string $motif = null): void
    {
        $this->logger?->log($level, 'stan.credit_commerce.http', array_filter([
            'method' => $method,
            'path' => $path,
            'status' => $status,
            'duration_ms' => (int) round((microtime(true) - $started) * 1000),
            'attempt' => $attempt,
            'error_code' => $code,
            'motif' => $motif,
        ], static fn ($v) => $v !== null));
    }
}
