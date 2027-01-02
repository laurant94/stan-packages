<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use Nyholm\Psr7\ServerRequest;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\Errors\ConfigurationException;
use Stan\CreditCommerce\Errors\CreditCommerceException;
use Stan\CreditCommerce\Tests\Support\Fixtures;
use Stan\CreditCommerce\Webhook\EventType;
use Stan\CreditCommerce\Webhook\InMemoryReplayStore;
use Stan\CreditCommerce\Webhook\PdoReplayStore;
use Stan\CreditCommerce\Webhook\Webhook;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;
use Stan\CreditCommerce\Webhook\WebhookVerifier;

final class WebhookRotationAndReplayTest extends TestCase
{
    private const TS = 1798818472;

    /** @return array<string, mixed> */
    private static function fixture(string $name = 'demande-creee'): array
    {
        return Fixtures::json('webhooks/'.$name.'.json');
    }

    public function testAListOfSecretsAcceptsAnyMatch(): void
    {
        $f = self::fixture();
        $id = $f['headers']['X-Event-Id'];

        self::assertSame($id, Webhook::verify($f['body'], $f['headers'], ['whsec_new_secret_after_rotation', $f['secret']], now: self::TS)->id);
        self::assertSame($id, Webhook::verify($f['body'], $f['headers'], [$f['secret'], 'whsec_other'], now: self::TS)->id);
        self::assertSame($id, Webhook::verify($f['body'], $f['headers'], ['', $f['secret']], now: self::TS)->id, 'empty entries are ignored');
        Webhook::verifySignature($f['body'], $f['headers']['X-Timestamp'], $f['headers']['X-Signature'], ['whsec_x', $f['secret']], now: self::TS);

        $request = new ServerRequest('POST', 'https://boutique.example/webhooks/sig', $f['headers'], $f['body']);
        self::assertSame(EventType::REQUEST_CREATED, Webhook::verifyRequest($request, ['whsec_x', $f['secret']], now: self::TS)->type);
    }

    public function testNoMatchingSecretIsRefused(): void
    {
        $f = self::fixture();
        try {
            Webhook::verify($f['body'], $f['headers'], ['whsec_a', 'whsec_b'], now: self::TS);
            self::fail('expected exception');
        } catch (WebhookVerificationException $e) {
            self::assertSame(WebhookVerificationException::SIGNATURE_MISMATCH, $e->reason);
        }
    }

    public function testEmptyListIsAConfigurationError(): void
    {
        $f = self::fixture();
        $this->expectException(ConfigurationException::class);
        Webhook::verify($f['body'], $f['headers'], ['', ''], now: self::TS);
    }

    public function testVerifierWithRotationAndReplayStore(): void
    {
        $f = self::fixture('demande-debloquee');
        // Laravel passes [webhook_secret, previous_webhook_secret]: null when the previous one is not set.
        $verifier = new WebhookVerifier(['whsec_new', $f['secret'], null], new InMemoryReplayStore(static fn (): int => self::TS));
        self::assertSame(2, $verifier->secretCount());
        self::assertTrue($verifier->hasReplayStore());
        self::assertStringNotContainsString($f['secret'], print_r($verifier, true));

        $event = $verifier->verify($f['body'], $f['headers'], self::TS);
        self::assertSame(EventType::REQUEST_DISBURSED, $event->type);
        self::assertTrue($verifier->claimOnce($event));
        self::assertFalse($verifier->claimOnce($event));

        $request = new ServerRequest('POST', 'https://boutique.example/webhooks/sig', $f['headers'], $f['body']);
        self::assertSame($event->id, $verifier->verifyRequest($request, self::TS)->id);
    }

    public function testVerifierTolerance(): void
    {
        $f = self::fixture();
        $verifier = new WebhookVerifier($f['secret'], tolerance: 10);
        try {
            $verifier->verify($f['body'], $f['headers'], self::TS + 11);
            self::fail('expected exception');
        } catch (WebhookVerificationException $e) {
            self::assertSame(WebhookVerificationException::TIMESTAMP_OUT_OF_TOLERANCE, $e->reason);
        }
    }

    public function testVerifierWithoutSecretOrStore(): void
    {
        try {
            new WebhookVerifier([null, '', '  ']);
            self::fail('expected exception');
        } catch (ConfigurationException $e) {
            self::assertInstanceOf(CreditCommerceException::class, $e);
            self::assertSame('configuration', $e->kind());
        }

        $f = self::fixture();
        $verifier = new WebhookVerifier($f['secret']);
        $event = $verifier->verify($f['body'], $f['headers'], self::TS);
        self::assertFalse($verifier->hasReplayStore());
        $this->expectException(ConfigurationException::class);
        $verifier->claimOnce($event);
    }

    #[RequiresPhpExtension('pdo_sqlite')]
    public function testPdoReplayStoreIsAtomicAndExpires(): void
    {
        $pdo = new \PDO('sqlite::memory:', options: [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);
        $now = 1_000_000;
        $store = new PdoReplayStore($pdo, clock: static function () use (&$now): int {
            return $now;
        });
        $store->createTable();
        $store->createTable(); // IF NOT EXISTS

        self::assertTrue($store->claim('evt-1', 60));
        self::assertFalse($store->claim('evt-1', 60), 'duplicate');
        self::assertTrue($store->claim('evt-2', 60));

        // a second store on the same table (another worker) sees the claim
        $other = new PdoReplayStore($pdo, clock: static fn (): int => 1_000_010);
        self::assertFalse($other->claim('evt-1', 60));

        $now += 61; // expired: taken over once, atomically
        self::assertTrue($store->claim('evt-1', 60));
        self::assertFalse($store->claim('evt-1', 60));

        $now += 1000;
        self::assertSame(2, $store->purgeExpired());
        self::assertSame(0, (int) $pdo->query('SELECT COUNT(*) FROM '.PdoReplayStore::DEFAULT_TABLE)->fetchColumn());
        self::assertSame(64, strlen(hash('sha256', 'evt-1')), 'keys are sha256 (CHAR(64))');
    }

    #[RequiresPhpExtension('pdo_sqlite')]
    public function testPdoReplayStoreWithWebhookClaimOnce(): void
    {
        $pdo = new \PDO('sqlite::memory:');
        $pdo->exec(PdoReplayStore::createTableSql('custom_events'));
        $store = new PdoReplayStore($pdo, 'custom_events');
        $f = self::fixture();
        $event = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);

        self::assertTrue(Webhook::claimOnce($event, $store));
        self::assertFalse(Webhook::claimOnce($event, $store));
    }

    public function testPdoReplayStoreRejectsAnInvalidTableName(): void
    {
        if (! extension_loaded('pdo_sqlite')) {
            self::markTestSkipped('pdo_sqlite');
        }
        $this->expectException(ConfigurationException::class);
        new PdoReplayStore(new \PDO('sqlite::memory:'), 'events; DROP TABLE x');
    }
}
