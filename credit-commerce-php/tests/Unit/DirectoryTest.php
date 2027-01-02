<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use Nyholm\Psr7\Factory\Psr17Factory;
use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\Directory\Base64Url;
use Stan\CreditCommerce\Directory\DirectoryClient;
use Stan\CreditCommerce\Directory\DirectoryException;
use Stan\CreditCommerce\Directory\DirectoryVerifier;
use Stan\CreditCommerce\Directory\InMemoryCacheStore;
use Stan\CreditCommerce\Directory\TrustedKeys;
use Stan\CreditCommerce\Tests\Support\Fixtures;
use Stan\CreditCommerce\Tests\Support\MockHttpClient;

final class DirectoryTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $vector;

    protected function setUp(): void
    {
        $this->vector = Fixtures::json('directory/directory-vector.json');
    }

    private function now(): \DateTimeImmutable
    {
        return new \DateTimeImmutable($this->vector['now']);
    }

    /** @return array{0: string, 1: string} [public key b64url, secret key raw] */
    private static function keypair(): array
    {
        $kp = sodium_crypto_sign_keypair();

        return [Base64Url::encode(sodium_crypto_sign_publickey($kp)), sodium_crypto_sign_secretkey($kp)];
    }

    /**
     * Test signer: canonical JSON content (licence SPEC section 3), Ed25519 over "b64(header).b64(content)".
     *
     * @param array<string, mixed> $content
     * @param array<string, mixed>|null $header
     */
    private static function seal(array $content, string $secret, string $kid, ?array $header = null, bool $armor = true): string
    {
        $h = Base64Url::encode(json_encode($header ?? ['fmt' => 1, 'alg' => 'Ed25519', 'kid' => $kid, 'typ' => 'directory'], JSON_THROW_ON_ERROR));
        $p = Base64Url::encode(self::canonical($content));
        $compact = $h.'.'.$p.'.'.Base64Url::encode(sodium_crypto_sign_detached($h.'.'.$p, $secret));

        return $armor ? "-----BEGIN FINANCIAL IMF DIRECTORY-----\n".chunk_split($compact, 64, "\n")."-----END FINANCIAL IMF DIRECTORY-----" : $compact;
    }

    private static function canonical(mixed $v): string
    {
        if (is_array($v) && ! array_is_list($v)) {
            $v = array_filter($v, static fn ($x) => $x !== null);
            ksort($v, SORT_STRING);

            return '{'.implode(',', array_map(static fn ($k, $x) => json_encode((string) $k, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES).':'.self::canonical($x), array_keys($v), $v)).'}';
        }
        if (is_array($v)) {
            return '['.implode(',', array_map([self::class, 'canonical'], $v)).']';
        }

        return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }

    public function testSharedVectorVerifies(): void
    {
        $verifier = new DirectoryVerifier([$this->vector['kid'] => $this->vector['public_key']]);
        $directory = $verifier->verify($this->vector['armored'], $this->now());

        self::assertSame($this->vector['kid'], $directory->kid);
        self::assertCount($this->vector['expected']['entries'], $directory->entries);
        self::assertSame($this->vector['expected']['valid_until'], $directory->validUntil);
        $imfs = $directory->creditCommerceImfs();
        self::assertSame($this->vector['expected']['credit_commerce_imfs'], array_map(static fn ($e) => $e->id, $imfs));
        self::assertSame($this->vector['expected']['api_externe'], $imfs[0]->externalApiUrl);
        self::assertSame('BJ', $imfs[0]->country);
        self::assertNotSame($imfs[0]->mobileApiUrl, $imfs[0]->externalApiUrl);

        $old = $directory->find('5c8d9e0f-0000-4000-8000-000000000000:1');
        self::assertNotNull($old);
        self::assertNull($old->externalApiUrl, 'SIG older than 2.8.0: api_externe absent');
        self::assertFalse($old->offersCreditCommerce());

        $withdrawn = $directory->find('7a1b2c3d-0000-4000-8000-000000000000:3');
        self::assertTrue($withdrawn?->offersCreditCommerce());
        self::assertFalse($withdrawn?->isActive(), 'indisponible entries are filtered out');
        self::assertContains('futur_module', $withdrawn?->modules ?? [], 'unknown module codes are kept and ignored');
    }

    public function testCompactFormIsAccepted(): void
    {
        $compact = preg_replace('/-----[A-Z ]+-----|\s+/', '', $this->vector['armored']);
        $verifier = new DirectoryVerifier([$this->vector['kid'] => $this->vector['public_key']]);
        self::assertCount(3, $verifier->verify((string) $compact, $this->now())->entries);
    }

    public function testCrlfIsTolerated(): void
    {
        $verifier = new DirectoryVerifier([$this->vector['kid'] => $this->vector['public_key']]);
        self::assertCount(3, $verifier->verify(str_replace("\n", "\r\n", "  ".$this->vector['armored']."\n"), $this->now())->entries);
    }

    public function testExpiredDirectoryIsRefused(): void
    {
        $this->expectReason(DirectoryException::EXPIRED, fn () => (new DirectoryVerifier([$this->vector['kid'] => $this->vector['public_key']]))
            ->verify($this->vector['armored'], new \DateTimeImmutable('2027-01-04T10:00:01Z')));
    }

    public function testProductionKeyDoesNotAcceptTheTestVector(): void
    {
        $this->expectReason(DirectoryException::KID_UNKNOWN, fn () => (new DirectoryVerifier())->verify($this->vector['armored'], $this->now()));
        self::assertArrayHasKey('2026-01', TrustedKeys::PRODUCTION);
    }

    public function testTamperedContentIsRefused(): void
    {
        $parts = explode('.', (string) preg_replace('/-----[A-Z ]+-----|\s+/', '', $this->vector['armored']));
        $content = json_decode(Base64Url::decode($parts[1]), true);
        $content['imf'][1]['modules'][] = 'credit_commerce';
        $parts[1] = Base64Url::encode((string) json_encode($content));

        $this->expectReason(DirectoryException::SIGNATURE_INVALID, fn () => (new DirectoryVerifier([$this->vector['kid'] => $this->vector['public_key']]))
            ->verify(implode('.', $parts), $this->now()));
    }

    public function testGeneratedKeypairAndHeaderChecks(): void
    {
        [$public, $secret] = self::keypair();
        $content = ['issued_at' => '2026-12-31T00:00:00Z', 'valid_until' => '2027-01-07T00:00:00Z', 'imf' => [['installation_id' => 'a:1', 'nom' => 'Test', 'etat' => 'actif', 'modules' => ['credit_commerce'], 'api_externe' => 'https://sig.test.example/api/externe/v1']]];
        $verifier = new DirectoryVerifier(['k1' => $public]);

        self::assertSame('https://sig.test.example/api/externe/v1', $verifier->verify(self::seal($content, $secret, 'k1'), $this->now())->creditCommerceImfs()[0]->externalApiUrl);

        [$otherPublic] = self::keypair();
        $this->expectReason(DirectoryException::SIGNATURE_INVALID, fn () => (new DirectoryVerifier(['k1' => $otherPublic]))->verify(self::seal($content, $secret, 'k1'), $this->now()));
        $this->expectReason(DirectoryException::FMT_UNKNOWN, fn () => $verifier->verify(self::seal($content, $secret, 'k1', ['fmt' => 2, 'alg' => 'Ed25519', 'kid' => 'k1', 'typ' => 'directory']), $this->now()));
        $this->expectReason(DirectoryException::ALG_UNSUPPORTED, fn () => $verifier->verify(self::seal($content, $secret, 'k1', ['fmt' => 1, 'alg' => 'RS256', 'kid' => 'k1', 'typ' => 'directory']), $this->now()));
        $this->expectReason(DirectoryException::TYPE_UNEXPECTED, fn () => $verifier->verify(self::seal($content, $secret, 'k1', ['fmt' => 1, 'alg' => 'Ed25519', 'kid' => 'k1', 'typ' => 'licence']), $this->now()));
        $this->expectReason(DirectoryException::KID_UNKNOWN, fn () => $verifier->verify(self::seal($content, $secret, 'k2'), $this->now()));
        $this->expectReason(DirectoryException::KID_UNKNOWN, fn () => (new DirectoryVerifier(['cfg-2026-01' => $public]))->verify(self::seal($content, $secret, 'cfg-2026-01'), $this->now()));
        $this->expectReason(DirectoryException::FORMAT_INVALID, fn () => $verifier->verify('a.b', $this->now()));
        $this->expectReason(DirectoryException::FORMAT_INVALID, fn () => $verifier->verify("-----BEGIN FINANCIAL IMF DIRECTORY-----\nabc\n-----END FINANCIAL LICENCE-----", $this->now()));
        $armoredLicence = str_replace('FINANCIAL IMF DIRECTORY', 'FINANCIAL LICENCE', self::seal($content, $secret, 'k1'));
        $this->expectReason(DirectoryException::TYPE_UNEXPECTED, fn () => $verifier->verify($armoredLicence, $this->now()));
    }

    public function testNonObjectSignedContentIsRefused(): void
    {
        [$public, $secret] = self::keypair();
        $h = Base64Url::encode('{"fmt":1,"alg":"Ed25519","kid":"k1","typ":"directory"}');
        $p = Base64Url::encode('[1,2]');
        $text = $h.'.'.$p.'.'.Base64Url::encode(sodium_crypto_sign_detached($h.'.'.$p, $secret));
        $this->expectReason(DirectoryException::CONTENT_INVALID, fn () => (new DirectoryVerifier(['k1' => $public]))->verify($text, $this->now()));
    }

    public function testClientFetchesCachesAndReverifies(): void
    {
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $clock = new \DateTimeImmutable($this->vector['now']);
        $client = new DirectoryClient(
            trustedKeys: [$this->vector['kid'] => $this->vector['public_key']],
            cache: new InMemoryCacheStore(static fn (): int => 1798761600),
            httpClient: $http,
            requestFactory: new Psr17Factory(),
            language: 'en',
            clock: static function () use (&$clock): \DateTimeImmutable {
                return $clock;
            },
        );

        self::assertCount(1, $client->creditCommerceImfs());
        self::assertSame(DirectoryClient::DEFAULT_URL, (string) $http->last()->getUri());
        self::assertSame('en', $http->last()->getHeaderLine('Accept-Language'));
        self::assertCount(1, $client->creditCommerceImfs(), 'second call served from the cache');
        self::assertCount(1, $http->requests);

        // Cached copy expired by valid_until: downloaded again, and the new copy is expired too.
        $clock = new \DateTimeImmutable('2027-01-05T00:00:00Z');
        $http->queueJson(200, $this->vector['response']);
        $this->expectReason(DirectoryException::EXPIRED, fn () => $client->fetch());
        self::assertCount(2, $http->requests);
    }

    public function testRemoteKeysWhenAllowed(): void
    {
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $http->queueJson(200, $this->vector['keys_response']);
        $client = new DirectoryClient(trustedKeys: [], allowRemoteKeys: true, httpClient: $http, requestFactory: new Psr17Factory(), clock: fn () => $this->now());

        self::assertCount(3, $client->fetch()->entries);
        self::assertSame(DirectoryClient::DEFAULT_KEYS_URL, (string) $http->last()->getUri());
    }

    public function testRevokedRemoteKeyIsRefused(): void
    {
        $keys = $this->vector['keys_response'];
        $keys['data'][0]['status'] = 'revoked';
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $http->queueJson(200, $keys);
        $client = new DirectoryClient(trustedKeys: [], allowRemoteKeys: true, httpClient: $http, requestFactory: new Psr17Factory(), clock: fn () => $this->now());

        $this->expectReason(DirectoryException::KID_REVOKED, fn () => $client->fetch());
    }

    public function testRevokedAtMarksTheMatchingKidRevoked(): void
    {
        $keys = $this->vector['keys_response'];
        $keys['data'][0]['revoked_at'] = '2027-01-01T00:00:00Z'; // status still "active": revoked_at is enough
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $http->queueJson(200, $keys);
        $client = new DirectoryClient(trustedKeys: [], allowRemoteKeys: true, httpClient: $http, requestFactory: new Psr17Factory(), clock: fn () => $this->now());

        try {
            $client->fetch();
            self::fail('A revoked kid must be refused.');
        } catch (DirectoryException $e) {
            self::assertSame(DirectoryException::KID_REVOKED, $e->reason);
            self::assertSame('KID_REVOQUE', $e->reason);
            self::assertSame('directory', $e->kind());
        }
    }

    public function testAnotherRevokedKidLeavesTheEnvelopeKidUnknown(): void
    {
        $keys = $this->vector['keys_response'];
        $keys['data'][0]['kid'] = 'old-2025';
        $keys['data'][0]['revoked_at'] = '2026-01-01T00:00:00Z';
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $http->queueJson(200, $keys);
        $client = new DirectoryClient(trustedKeys: [], allowRemoteKeys: true, httpClient: $http, requestFactory: new Psr17Factory(), clock: fn () => $this->now());

        $this->expectReason(DirectoryException::KID_UNKNOWN, fn () => $client->fetch());
    }

    public function testPinnedKeyDoesNotDownloadTheKeys(): void
    {
        $http = new MockHttpClient();
        $http->queueJson(200, $this->vector['response']);
        $client = new DirectoryClient(trustedKeys: [$this->vector['kid'] => $this->vector['public_key']], allowRemoteKeys: true, httpClient: $http, requestFactory: new Psr17Factory(), clock: fn () => $this->now());

        self::assertSame($this->vector['kid'], $client->fetch()->kid);
        self::assertCount(1, $http->requests);
    }

    public function testHttpErrorsAreReported(): void
    {
        $http = new MockHttpClient();
        $http->queueJson(429, ['success' => false, 'data' => null, 'error' => ['code' => 'LIMITE_DEBIT', 'message' => 'Trop de requêtes : réessayez plus tard.']], ['Retry-After' => '30']);
        $client = new DirectoryClient(httpClient: $http, requestFactory: new Psr17Factory());
        try {
            $client->fetch();
            self::fail('expected exception');
        } catch (DirectoryException $e) {
            self::assertSame(DirectoryException::HTTP_ERROR, $e->reason);
            self::assertStringContainsString('LIMITE_DEBIT', $e->getMessage());
            self::assertStringContainsString('30', $e->getMessage());
        }
    }

    private function expectReason(string $reason, callable $fn): void
    {
        try {
            $fn();
            self::fail('DirectoryException '.$reason.' expected');
        } catch (DirectoryException $e) {
            self::assertSame($reason, $e->reason, $e->getMessage());
        }
    }
}
