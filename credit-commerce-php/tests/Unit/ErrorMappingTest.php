<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use Nyholm\Psr7\Factory\Psr17Factory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Errors\ApiException;
use Stan\CreditCommerce\Errors\BusinessRuleException;
use Stan\CreditCommerce\Errors\CreditCommerceException;
use Stan\CreditCommerce\Errors\ErrorFactory;
use Stan\CreditCommerce\Errors\ValidationException;
use Stan\CreditCommerce\Tests\Support\Fixtures;
use Stan\CreditCommerce\Tests\Support\MockHttpClient;

final class ErrorMappingTest extends TestCase
{
    /** @return iterable<string, array{string}> */
    public static function errorFixtures(): iterable
    {
        foreach (Fixtures::files('errors') as $file) {
            yield basename($file, '.json') => [$file];
        }
    }

    #[DataProvider('errorFixtures')]
    public function testSharedErrorFixture(string $file): void
    {
        $fixture = json_decode((string) file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $http = new MockHttpClient();
        $http->queueJson($fixture['status'], $fixture['body'], $fixture['headers'] ?? []);
        $f = new Psr17Factory();
        $client = new CreditCommerceClient(new ClientConfig('https://sig.imf.example/api/externe/v1', 'k', maxRetries: 0), $http, $f, $f);

        try {
            $client->getRequest('9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e');
            self::fail('an exception was expected');
        } catch (ApiException $e) {
            self::assertInstanceOf(CreditCommerceException::class, $e);
            self::assertSame($fixture['expected']['kind'], $e->kind());
            self::assertSame($fixture['body']['error']['code'], $e->getErrorCode());
            self::assertSame($fixture['body']['error']['message'], $e->getMessage());
            self::assertSame($fixture['status'], $e->getHttpStatus());
            self::assertSame($fixture['body']['error']['details'] ?? [], $e->getDetails());
            self::assertSame($fixture['expected']['retryAfter'], $e->getRetryAfter());
        }
    }

    public function testValidationFieldErrors(): void
    {
        $f = Fixtures::json('errors/validation.json');
        $e = ErrorFactory::fromResponse(422, [], $f['body']);
        self::assertInstanceOf(ValidationException::class, $e);
        self::assertSame(['Le champ montant doit être un nombre.'], $e->getFieldErrors()['montant']);
        self::assertCount(3, $e->getFieldErrors());
    }

    public function testBusinessRuleReason(): void
    {
        $f = Fixtures::json('errors/business-rule-cancel.json');
        $e = ErrorFactory::fromResponse(409, [], $f['body']);
        self::assertInstanceOf(BusinessRuleException::class, $e);
        self::assertSame(BusinessRuleException::CANCELLATION_IMPOSSIBLE, $e->getReason());
        self::assertSame('livraison_autorisee', $e->getCurrentStatus());

        $amount = ErrorFactory::fromResponse(422, [], Fixtures::json('errors/business-rule-return-amount.json')['body']);
        self::assertInstanceOf(BusinessRuleException::class, $amount);
        self::assertSame(170000, $amount->getDetails()['maximum']);
    }

    public function testRequestIdIsKeptWhenProvided(): void
    {
        $e = ErrorFactory::fromResponse(500, ['x-request-id' => 'req-123'], ['success' => false, 'error' => ['code' => 'ERREUR_INTERNE', 'message' => 'x']]);
        self::assertSame('req-123', $e->getRequestId());
        self::assertTrue($e->isRetryable());

        $meta = ErrorFactory::fromResponse(429, [], ['success' => false, 'error' => ['code' => 'LIMITE_DEBIT', 'message' => 'x'], 'meta' => ['request_id' => 'req-456']]);
        self::assertSame('req-456', $meta->getRequestId());
        self::assertSame('rate_limit', $meta->kind());
    }

    public function testUnknownCodeFallsBackToGenericApiException(): void
    {
        $e = ErrorFactory::fromResponse(405, [], ['success' => false, 'error' => ['code' => 'METHODE_NON_AUTORISEE', 'message' => 'x']]);
        self::assertSame(ApiException::class, $e::class);
        self::assertSame('api', $e->kind());
        self::assertFalse($e->isRetryable());
    }
}
