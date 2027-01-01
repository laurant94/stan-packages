<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use Nyholm\Psr7\ServerRequest;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\Status\ShopOrderState;
use Stan\CreditCommerce\Tests\Support\Fixtures;
use Stan\CreditCommerce\Webhook\EventType;
use Stan\CreditCommerce\Webhook\InMemoryReplayStore;
use Stan\CreditCommerce\Webhook\Webhook;
use Stan\CreditCommerce\Webhook\WebhookVerificationException;

final class WebhookTest extends TestCase
{
    private const TS = 1798818472;

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function signatureVectors(): iterable
    {
        $v = Fixtures::json('webhooks/signature-vectors.json');
        foreach ($v['cases'] as $case) {
            yield $case['name'] => [$case + ['secret' => $v['secret'], 'tolerance' => $v['tolerance']]];
        }
    }

    /** @param array<string, mixed> $case */
    #[DataProvider('signatureVectors')]
    public function testSharedSignatureVectors(array $case): void
    {
        $headers = ['X-Signature' => $case['signature'], 'X-Timestamp' => (string) $case['timestamp']];
        try {
            $event = Webhook::verify($case['body'], $headers, $case['secret'], $case['tolerance'], $case['now']);
            self::assertSame('valid', $case['expected']);
            self::assertSame(EventType::REQUEST_DISBURSED, $event->type);
        } catch (WebhookVerificationException $e) {
            self::assertSame($case['expected'], $e->reason);
        }
    }

    /** @return iterable<string, array{string}> */
    public static function eventFixtures(): iterable
    {
        foreach (Fixtures::files('webhooks') as $file) {
            if (! str_ends_with($file, 'signature-vectors.json')) {
                yield basename($file, '.json') => [$file];
            }
        }
    }

    #[DataProvider('eventFixtures')]
    public function testEveryEventFixtureVerifiesAndParses(string $file): void
    {
        $f = json_decode((string) file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $event = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);

        self::assertSame($f['headers']['X-Event-Id'], $event->id);
        self::assertSame($f['headers']['X-Event-Type'], $event->type);
        self::assertContains($event->type, EventType::ALL);
        self::assertSame('9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e', $event->requestRef->id);
        self::assertSame('CMD-2026-001542', $event->requestRef->orderReference);
        self::assertSame(1, $event->deliveryAttempt);
        if (in_array($event->type, EventType::SHORT_REQUEST_EVENTS, true)) {
            self::assertNull($event->request);
        } else {
            self::assertNotNull($event->request);
            self::assertNull($event->request->links, 'links are always null in webhooks');
            self::assertSame($event->request->status, $event->status());
        }
    }

    public function testTypedPayloads(): void
    {
        $load = fn (string $name) => Fixtures::json("webhooks/$name.json");

        $f = $load('demande-debloquee');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertFalse($e->request?->canDeliver(), 'demande.debloquee carries livraison.autorisee = false');
        self::assertSame(ShopOrderState::PaidHoldShipment, $e->request?->shopState());

        $f = $load('demande-livraison-autorisee');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertTrue($e->request?->canDeliver());

        $f = $load('demande-refusee');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertTrue($e->request?->isRefused());
        self::assertSame('non_eligible', $e->request?->decision?->reason);

        $f = $load('demande-echec-deblocage');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame('solde_insuffisant', $e->request?->failure?->code);

        $f = $load('adhesion-creee');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame('en_attente_validation', $e->membership?->status);

        $f = $load('retour-effectue');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame(100000, $e->return?->amount);
        self::assertSame('retour_partiel', $e->status());

        $f = $load('credit-solde');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame('2027-07-01T09:00:00+00:00', $e->creditSettledAt);
        self::assertSame('soldee', $e->status());

        $f = $load('echeance-payee');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame('reglee', $e->instalment?->status);
        self::assertFalse($e->instalment?->late);

        $f = $load('echeance-en-retard');
        $e = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
        self::assertSame(3, $e->instalment?->daysLate);
        self::assertSame(46590, $e->instalment?->remainingDue);
    }

    public function testServerStyleAndLowerCaseHeaders(): void
    {
        $f = Fixtures::json('webhooks/demande-creee.json');
        $server = [
            'HTTP_X_SIGNATURE' => $f['headers']['X-Signature'],
            'HTTP_X_TIMESTAMP' => $f['headers']['X-Timestamp'],
            'HTTP_X_EVENT_ID' => $f['headers']['X-Event-Id'],
        ];
        self::assertSame($f['headers']['X-Event-Id'], Webhook::verify($f['body'], $server, $f['secret'], now: self::TS)->id);

        $lower = array_change_key_case(array_map(static fn ($v) => [$v], $f['headers']));
        self::assertSame($f['headers']['X-Event-Id'], Webhook::verify($f['body'], $lower, $f['secret'], now: self::TS)->id);
    }

    public function testMissingHeaders(): void
    {
        $f = Fixtures::json('webhooks/demande-creee.json');
        $this->expectExceptionObject(new WebhookVerificationException(WebhookVerificationException::MISSING_HEADER, 'Missing X-Signature or X-Timestamp header.'));
        Webhook::verify($f['body'], ['X-Timestamp' => '1'], $f['secret']);
    }

    public function testInvalidTimestamp(): void
    {
        try {
            Webhook::verify('{}', ['X-Signature' => 'sha256=00', 'X-Timestamp' => 'abc'], 's');
            self::fail('expected exception');
        } catch (WebhookVerificationException $e) {
            self::assertSame(WebhookVerificationException::INVALID_TIMESTAMP, $e->reason);
        }
    }

    public function testEventIdMismatch(): void
    {
        $f = Fixtures::json('webhooks/demande-creee.json');
        $f['headers']['X-Event-Id'] = '00000000-0000-4000-8000-999999999999';
        try {
            Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);
            self::fail('expected exception');
        } catch (WebhookVerificationException $e) {
            self::assertSame(WebhookVerificationException::EVENT_ID_MISMATCH, $e->reason);
        }
    }

    public function testSignedButNotAnEvent(): void
    {
        $body = '{"hello":"world"}';
        try {
            Webhook::verify($body, ['X-Signature' => Webhook::sign('whsec_x', self::TS, $body), 'X-Timestamp' => (string) self::TS], 'whsec_x', now: self::TS);
            self::fail('expected exception');
        } catch (WebhookVerificationException $e) {
            self::assertSame(WebhookVerificationException::INVALID_PAYLOAD, $e->reason);
        }
    }

    public function testReplayProtection(): void
    {
        $f = Fixtures::json('webhooks/demande-debloquee.json');
        $now = self::TS;
        $store = new InMemoryReplayStore(static function () use (&$now): int {
            return $now;
        });
        $event = Webhook::verify($f['body'], $f['headers'], $f['secret'], now: self::TS);

        self::assertTrue(Webhook::claimOnce($event, $store));
        // Same X-Event-Id replayed by the IMF with a new X-Timestamp: signature valid, but already processed.
        $replayTs = self::TS + 3600;
        $replay = Webhook::verify($f['body'], ['X-Signature' => Webhook::sign($f['secret'], $replayTs, $f['body']), 'X-Timestamp' => (string) $replayTs, 'X-Event-Id' => $event->id], $f['secret'], now: $replayTs);
        self::assertFalse(Webhook::claimOnce($replay, $store));

        $now += Webhook::DEFAULT_REPLAY_TTL + 1;
        self::assertTrue(Webhook::claimOnce($replay, $store), 'forgotten after the TTL');
    }

    public function testPsr7Request(): void
    {
        $f = Fixtures::json('webhooks/retour-effectue.json');
        $request = new ServerRequest('POST', 'https://boutique.example/webhooks/sig', $f['headers'], $f['body']);
        self::assertSame(EventType::RETURN_EXECUTED, Webhook::verifyRequest($request, $f['secret'], now: self::TS)->type);
    }

    public function testSignatureMatchesTheDocumentedFormula(): void
    {
        self::assertSame('sha256='.hash_hmac('sha256', '1700000000.{}', 'whsec_abc'), Webhook::sign('whsec_abc', 1700000000, '{}'));
    }
}
