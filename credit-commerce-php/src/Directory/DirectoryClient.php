<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

use Psr\Http\Client\ClientExceptionInterface;
use Psr\Http\Client\ClientInterface;
use Psr\Http\Message\RequestFactoryInterface;
use Stan\CreditCommerce\Http\HttpClientFactory;
use Stan\CreditCommerce\Version;

/**
 * Fetches, verifies and caches the public IMF directory of the licence service (api_externe.md section 3).
 *
 * No authentication, no parameters, 120 requests per minute per IP. The signature is re-verified at each load from
 * the cache; the cache TTL defaults to 24 hours (as the members' app) and valid_until is always enforced.
 */
final class DirectoryClient
{
    public const DEFAULT_URL = 'https://licencef.qctgroup.net/api/v1/annuaire';
    public const DEFAULT_KEYS_URL = 'https://licencef.qctgroup.net/api/v1/keys';
    public const DEFAULT_TTL = 86400;

    private const CACHE_KEY = 'stan_credit_commerce_directory';

    private readonly ClientInterface $http;
    private readonly RequestFactoryInterface $requests;
    private readonly DirectoryVerifier $verifier;
    private readonly CacheStore $cache;
    /** @var \Closure(): \DateTimeImmutable */
    private readonly \Closure $clock;

    /**
     * @param array<string, string> $trustedKeys pinned keys, kid => base64url (default: production key 2026-01)
     * @param bool $allowRemoteKeys when the kid is not pinned, download GET /keys and accept a production key of that
     *                              kid that is not revoked (weaker than pinning: it trusts TLS only); when /keys marks
     *                              the kid of the envelope revoked (revoked_at set, or status "revoked"), the
     *                              directory is refused with DirectoryException::KID_REVOKED
     * @param (\Closure(): \DateTimeImmutable)|null $clock
     */
    public function __construct(
        private readonly string $url = self::DEFAULT_URL,
        private readonly array $trustedKeys = TrustedKeys::PRODUCTION,
        private readonly bool $allowRemoteKeys = false,
        private readonly string $keysUrl = self::DEFAULT_KEYS_URL,
        private readonly int $ttl = self::DEFAULT_TTL,
        ?CacheStore $cache = null,
        ?ClientInterface $httpClient = null,
        ?RequestFactoryInterface $requestFactory = null,
        private readonly ?string $language = null,
        ?\Closure $clock = null,
    ) {
        $this->verifier = new DirectoryVerifier($this->trustedKeys);
        $this->cache = $cache ?? new InMemoryCacheStore();
        $this->http = $httpClient ?? HttpClientFactory::client(10.0);
        $this->requests = $requestFactory ?? HttpClientFactory::requestFactory();
        $this->clock = $clock ?? static fn (): \DateTimeImmutable => new \DateTimeImmutable();
    }

    /** Verified directory, from the cache when fresh (re-verified), otherwise downloaded. */
    public function fetch(bool $forceRefresh = false): Directory
    {
        if (! $forceRefresh && ($cached = $this->cache->get(self::CACHE_KEY)) !== null) {
            try {
                return $this->verify($cached);
            } catch (DirectoryException) {
                // expired or no longer trusted: download again
            }
        }

        $armored = $this->download();
        $directory = $this->verify($armored);
        $this->cache->set(self::CACHE_KEY, $armored, $this->ttl);

        return $directory;
    }

    /**
     * Active IMFs offering the online purchase credit, with their api_externe address (null: ask the IMF).
     *
     * @return list<DirectoryEntry>
     */
    public function creditCommerceImfs(bool $forceRefresh = false): array
    {
        return $this->fetch($forceRefresh)->creditCommerceImfs();
    }

    private function verify(string $armored): Directory
    {
        $extra = null;
        $kid = $this->verifier->kidOf($armored);
        if ($this->allowRemoteKeys && ! $this->isPinned($kid)) {
            [$extra, $revoked] = $this->remoteKeys();
            if (isset($revoked[$kid])) {
                throw new DirectoryException(DirectoryException::KID_REVOKED, sprintf('Signing key "%s" is revoked (GET /keys): the directory is refused.', $kid));
            }
        }

        return $this->verifier->verify($armored, ($this->clock)(), $extra);
    }

    private function isPinned(string $kid): bool
    {
        return isset($this->trustedKeys[$kid]);
    }

    private function download(): string
    {
        $body = $this->getJson($this->url);
        $armored = $body['data']['annuaire'] ?? null;
        if (! is_string($armored)) {
            throw new DirectoryException(DirectoryException::FORMAT_INVALID, 'Response without data.annuaire.');
        }

        return $armored;
    }

    /**
     * Production keys of /keys that are not revoked and not configuration keys, and the kids marked revoked.
     *
     * @return array{0: array<string, string>, 1: array<string, true>}
     */
    private function remoteKeys(): array
    {
        $keys = [];
        $revoked = [];
        $data = $this->getJson($this->keysUrl)['data'] ?? [];
        foreach (is_array($data) ? $data : [] as $key) {
            if (! is_array($key) || ! is_string($key['kid'] ?? null)) {
                continue;
            }
            if (($key['status'] ?? null) === 'revoked' || ($key['revoked_at'] ?? null) !== null) {
                $revoked[$key['kid']] = true;
                continue;
            }
            if (! is_string($key['public_key'] ?? null) || ($key['alg'] ?? 'Ed25519') !== 'Ed25519'
                || ($key['environment'] ?? null) !== 'production' || TrustedKeys::isConfigKid($key['kid'])) {
                continue;
            }
            $keys[$key['kid']] = $key['public_key'];
        }

        return [$keys, $revoked];
    }

    /** @return array<array-key, mixed> */
    private function getJson(string $url): array
    {
        $request = $this->requests->createRequest('GET', $url)
            ->withHeader('Accept', 'application/json')
            ->withHeader('User-Agent', Version::USER_AGENT);
        if ($this->language !== null) {
            $request = $request->withHeader('Accept-Language', $this->language);
        }
        try {
            $response = $this->http->sendRequest($request);
        } catch (ClientExceptionInterface $e) {
            throw new DirectoryException(DirectoryException::HTTP_ERROR, 'Directory unreachable: '.$e->getMessage(), $e);
        }
        $status = $response->getStatusCode();
        try {
            $body = json_decode((string) $response->getBody(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new DirectoryException(DirectoryException::HTTP_ERROR, sprintf('Directory answered HTTP %d without JSON.', $status), $e);
        }
        if ($status !== 200 || ! is_array($body) || ($body['success'] ?? false) !== true) {
            $code = is_array($body) && is_array($body['error'] ?? null) && is_string($body['error']['code'] ?? null) ? $body['error']['code'] : 'HTTP_'.$status;
            $retry = $response->getHeaderLine('Retry-After');
            throw new DirectoryException(DirectoryException::HTTP_ERROR, sprintf('Directory error %s (HTTP %d)%s.', $code, $status, $retry !== '' ? ', retry after '.$retry.' s' : ''));
        }

        return $body;
    }
}
