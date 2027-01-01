<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use Nyholm\Psr7\Factory\Psr17Factory;
use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\ClientConfig;
use Stan\CreditCommerce\CreditCommerceClient;
use Stan\CreditCommerce\Directory\DirectoryEntry;
use Stan\CreditCommerce\Errors\AccessBlockedException;
use Stan\CreditCommerce\Errors\ConfigurationException;
use Stan\CreditCommerce\Errors\RateLimitException;
use Stan\CreditCommerce\Errors\ServerException;
use Stan\CreditCommerce\Errors\TransportException;
use Stan\CreditCommerce\Errors\UnexpectedResponseException;
use Stan\CreditCommerce\Errors\ValidationException;
use Stan\CreditCommerce\Idempotency;
use Stan\CreditCommerce\Model\Customer;
use Stan\CreditCommerce\Model\Item;
use Stan\CreditCommerce\Status\RequestStatus;
use Stan\CreditCommerce\Status\ShopOrderState;
use Stan\CreditCommerce\Tests\Support\Fixtures;
use Stan\CreditCommerce\Tests\Support\MockHttpClient;
use Stan\CreditCommerce\Tests\Support\TestLogger;
use Stan\CreditCommerce\Version;

final class ClientTest extends TestCase
{
    private const BASE = 'https://sig.imf.example/api/externe/v1';
    private const ID = '9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e';

    private MockHttpClient $http;
    private TestLogger $logger;
    /** @var list<int> */
    private array $sleeps = [];

    protected function setUp(): void
    {
        $this->http = new MockHttpClient();
        $this->logger = new TestLogger();
        $this->sleeps = [];
    }

    private function client(int $maxRetries = 2, ?string $language = null): CreditCommerceClient
    {
        $f = new Psr17Factory();

        return new CreditCommerceClient(
            new ClientConfig(self::BASE.'/', 'test-key-0000000000', maxRetries: $maxRetries, language: $language),
            $this->http,
            $f,
            $f,
            $this->logger,
            function (int $ms): void {
                $this->sleeps[] = $ms;
            },
        );
    }

    public function testGetOffers(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/offers.response.json'));
        $result = $this->client(language: 'fr')->getOffers(300000, duration: 6);

        $req = $this->http->last();
        self::assertSame('POST', $req->getMethod());
        self::assertSame(self::BASE.'/commerce/offres', (string) $req->getUri());
        self::assertSame('test-key-0000000000', $req->getHeaderLine('X-Api-Key'));
        self::assertSame('application/json', $req->getHeaderLine('Content-Type'));
        self::assertSame('application/json', $req->getHeaderLine('Accept'));
        self::assertSame('fr', $req->getHeaderLine('Accept-Language'));
        self::assertSame(Version::USER_AGENT, $req->getHeaderLine('User-Agent'));
        self::assertFalse($req->hasHeader('Idempotency-Key'));
        self::assertFalse($req->hasHeader('X-Device-Id'));
        self::assertSame(Fixtures::json('api/offers.request.json'), $this->http->lastJson());

        self::assertTrue($result->hasOffers());
        self::assertSame(['application', 'page'], $result->channels);
        self::assertFalse($result->sandbox);
        $offer = $result->offers[0];
        self::assertSame('ACHAT-EN-LIGNE', $offer->product->code);
        self::assertSame(6, $offer->durationMonths);
        self::assertSame(12.84, $offer->teg);
        self::assertSame(270000, $offer->financedAmount);
        self::assertSame(9540, $offer->totalCost);
        self::assertSame(279540, $offer->totalDue);
        self::assertSame(309540, $offer->totalPurchaseAmount);
        self::assertSame(46590, $offer->averageInstalment);
        self::assertCount(6, $offer->schedule);
        self::assertSame(43890, $offer->schedule[0]->principal);
        self::assertSame('immediate', $offer->deliveryRule);
        self::assertSame(Fixtures::json('api/offers.response.json')['data'], $result->raw);
    }

    public function testGetOffersExcluded(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/offers-excluded.response.json'));
        $result = $this->client()->getOffers(300000, 'ACHAT-EN-LIGNE', 24);

        self::assertSame(['montant' => 300000, 'produit' => 'ACHAT-EN-LIGNE', 'duree' => 24], $this->http->lastJson());
        self::assertFalse($result->hasOffers());
        self::assertSame('duree_non_autorisee', $result->excluded[0]->reason);
        self::assertSame(24, $result->excluded[0]->duration);
    }

    public function testCreateRequestGeneratesIdempotencyKey(): void
    {
        $this->http->queueJson(201, Fixtures::json('api/request-create.response.json'));
        $result = $this->client()->createRequest(
            orderReference: 'CMD-2026-001542',
            amount: 300000,
            duration: 6,
            items: [new Item('Réfrigérateur 200 L', 1, 300000, 'SKU-REF-200')],
            returnUrl: 'https://boutique.example/commande/1542/retour',
            product: 'ACHAT-EN-LIGNE',
            channels: ['application', 'page'],
            customer: new Customer(lastName: 'KOFFI', firstName: 'Ama', phone: '+22900000000', email: 'ama.koffi@example.com'),
        );

        $req = $this->http->last();
        self::assertSame(self::BASE.'/commerce/demandes', (string) $req->getUri());
        self::assertSame(Fixtures::json('api/request-create.request.json'), $this->http->lastJson());
        $key = $req->getHeaderLine('Idempotency-Key');
        self::assertTrue(Idempotency::isValid($key));
        self::assertSame($key, $result->idempotencyKey);
        self::assertFalse($result->replayed);

        $r = $result->request;
        self::assertSame(self::ID, $r->id);
        self::assertSame(RequestStatus::AwaitingCustomer, $r->statusEnum());
        self::assertNotNull($r->links);
        self::assertStringStartsWith('https://sig.imf.example/achat-en-ligne/', (string) $r->links->page);
        self::assertStringStartsWith('client://achats/', (string) $r->links->app);
        self::assertSame('2027-01-01T16:17:49+00:00', $r->expiresAt);
        self::assertSame('Réfrigérateur 200 L', $r->items[0]->label);
        self::assertSame(12.84, $r->offer?->teg);
        self::assertFalse($r->canDeliver());
        self::assertTrue($r->canCancel());
        self::assertTrue($r->isPending());
        self::assertSame(ShopOrderState::PendingPayment, $r->shopState());
        self::assertTrue($r->matchesOrder('CMD-2026-001542', 300000));
        self::assertFalse($r->matchesOrder('CMD-2026-001542', 299999));
        self::assertFalse($r->matchesOrder('CMD-OTHER'));
    }

    public function testCreateRequestReplayWithOwnKey(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/request-create.response.json'), ['Idempotent-Replay' => 'true']);
        $result = $this->client()->createRequest('CMD-2026-001542', 300000, 6, [['libelle' => 'Réfrigérateur 200 L']], 'https://boutique.example/r', idempotencyKey: 'cmd-1542-essai-1');

        self::assertSame('cmd-1542-essai-1', $this->http->last()->getHeaderLine('Idempotency-Key'));
        self::assertTrue($result->replayed);
        self::assertSame('cmd-1542-essai-1', $result->idempotencyKey);
        $body = $this->http->lastJson();
        self::assertArrayNotHasKey('client', (array) $body);
        self::assertArrayNotHasKey('canaux', (array) $body);
        self::assertArrayNotHasKey('produit', (array) $body);
    }

    public function testInvalidIdempotencyKeyIsRejectedLocally(): void
    {
        $this->expectException(ConfigurationException::class);
        $this->client()->createRequest('CMD-1', 1000, 6, [['libelle' => 'x']], 'https://boutique.example/r', idempotencyKey: 'short');
    }

    public function testGetRequest(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/request-get.response.json'));
        $r = $this->client()->getRequest(self::ID);

        self::assertSame('GET', $this->http->last()->getMethod());
        self::assertSame(self::BASE.'/commerce/demandes/'.self::ID, (string) $this->http->last()->getUri());
        self::assertSame('', (string) $this->http->last()->getBody());
        self::assertSame('livraison_autorisee', $r->status);
        self::assertTrue($r->canDeliver());
        self::assertTrue($r->delivery->authorized);
        self::assertSame('2027-01-01T15:47:52+00:00', $r->delivery->authorizedAt);
        self::assertSame(264600, $r->disbursement?->creditedAmount);
        self::assertSame(5400, $r->disbursement?->commission);
        self::assertSame('application', $r->consent?->channel);
        self::assertSame('automatique', $r->decision?->mode);
        self::assertSame('CR-2027-000001', $r->credit?->number);
        self::assertCount(6, $r->credit->schedule);
        self::assertNull($r->credit->schedule[0]->remainingDue);
        self::assertNull($r->links);
        self::assertSame(ShopOrderState::PaidReadyToShip, $r->shopState());
        self::assertSame('processing', $r->shopState()?->woocommerce());
        self::assertTrue($r->canReturn());
        self::assertFalse($r->isFinal());
    }

    public function testRequestIdIsEncodedInPath(): void
    {
        $this->http->queueJson(404, Fixtures::json('errors/not-found.json')['body']);
        try {
            $this->client()->getRequest('../tableau-de-bord');
            self::fail('expected exception');
        } catch (\Stan\CreditCommerce\Errors\NotFoundException) {
        }
        self::assertSame('/api/externe/v1/commerce/demandes/..%2Ftableau-de-bord', $this->http->last()->getUri()->getPath());
    }

    public function testListRequestsWithFilters(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/requests-list.response.json'));
        $page = $this->client()->listRequests(RequestStatus::DeliveryAuthorized, 'CMD-2026-001542', '2026-12-01', '2026-12-31', 1, 20);

        parse_str($this->http->last()->getUri()->getQuery(), $query);
        self::assertSame(['statut' => 'livraison_autorisee', 'reference_commande' => 'CMD-2026-001542', 'du' => '2026-12-01', 'au' => '2026-12-31', 'page' => '1', 'par_page' => '20'], $query);
        self::assertSame(1, $page->total);
        self::assertSame(20, $page->perPage);
        self::assertFalse($page->hasNextPage());
        self::assertSame(self::ID, $page->items[0]->id);
    }

    public function testIterateRequestsFollowsPages(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/requests-list-page1.response.json'));
        $this->http->queueJson(200, Fixtures::json('api/requests-list-page2.response.json'));

        $ids = [];
        foreach ($this->client()->iterateRequests(perPage: 2) as $request) {
            $ids[] = $request->id;
        }

        self::assertSame(['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'], $ids);
        self::assertCount(2, $this->http->requests);
        self::assertSame('page=2&par_page=2', $this->http->last()->getUri()->getQuery());
    }

    public function testCancelRequest(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/request-cancel.response.json'));
        $r = $this->client()->cancelRequest(self::ID, 'Commande annulée par le client', 'annul-cmd-1542-1');

        self::assertSame(self::BASE.'/commerce/demandes/'.self::ID.'/annulation', (string) $this->http->last()->getUri());
        self::assertSame('annul-cmd-1542-1', $this->http->last()->getHeaderLine('Idempotency-Key'));
        self::assertSame(Fixtures::json('api/request-cancel.request.json'), $this->http->lastJson());
        self::assertSame('annulee', $r->status);
        self::assertTrue($r->isFinal());
        self::assertSame('Commande annulée par le client', $r->cancellation?->reason);
    }

    public function testCancelWithoutReasonSendsEmptyObjectAndGeneratedKey(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/request-cancel.response.json'));
        $this->client()->cancelRequest(self::ID);

        self::assertSame('{}', (string) $this->http->last()->getBody());
        self::assertTrue(Idempotency::isValid($this->http->last()->getHeaderLine('Idempotency-Key')));
    }

    public function testCreateReturnPartial(): void
    {
        $this->http->queueJson(201, Fixtures::json('api/request-return.response.json'));
        $result = $this->client()->createReturn(self::ID, 'Article retourné par le client', 100000, 'retour-1542-01');

        self::assertSame(self::BASE.'/commerce/demandes/'.self::ID.'/retour', (string) $this->http->last()->getUri());
        self::assertSame(Fixtures::json('api/request-return.request.json'), $this->http->lastJson());
        self::assertSame('retour-1542-01', $result->idempotencyKey);
        self::assertFalse($result->replayed);
        self::assertSame('retour_partiel', $result->request->status);
        self::assertSame(100000, $result->request->returnedAmount);
        self::assertSame('partiel', $result->return->type);
        self::assertSame('effectue', $result->return->status);
        self::assertSame(100000, $result->return->merchantDebit);
        self::assertSame('api', $result->return->origin);
        self::assertSame(ShopOrderState::PartiallyRefunded, $result->request->shopState());
    }

    public function testCreateReturnFullReplay(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/request-return.response.json'), ['Idempotent-Replay' => 'true']);
        $result = $this->client()->createReturn(self::ID, 'Commande retournée');

        self::assertSame(['motif' => 'Commande retournée'], $this->http->lastJson());
        self::assertTrue($result->replayed);
    }

    public function testDashboard(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/dashboard.response.json'));
        $d = $this->client()->getDashboard('2026-12-03', '2027-01-01');

        self::assertSame('du=2026-12-03&au=2027-01-01', $this->http->last()->getUri()->getQuery());
        self::assertSame(self::BASE.'/commerce/tableau-de-bord?du=2026-12-03&au=2027-01-01', (string) $this->http->last()->getUri());
        self::assertSame('2026-12-03', $d->from);
        self::assertSame(1, $d->totalRequests);
        self::assertSame(1, $d->requestsByStatus['retour_partiel']);
        self::assertCount(18, $d->requestsByStatus);
        self::assertSame(100, $d->acceptanceRate);
        self::assertNull($d->lateRate);
        self::assertNull($d->activeCredits);
        self::assertSame(264600, $d->netCredited);
        self::assertSame(1, $d->creditsDisbursed);
        self::assertSame(1, $d->returnsCount);
        self::assertSame(0, $d->returnsInProgress);
    }

    public function testDashboardWithoutPeriodSendsNoQuery(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/dashboard.response.json'));
        $this->client()->getDashboard();
        self::assertSame('', $this->http->last()->getUri()->getQuery());
    }

    public function testSettlements(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/settlements.response.json'));
        $page = $this->client()->listSettlements('2026-12-03', '2027-01-01');

        self::assertSame(self::BASE.'/commerce/reglements?du=2026-12-03&au=2027-01-01', (string) $this->http->last()->getUri());
        $s = $page->items[0];
        self::assertSame(self::ID, $s->requestId);
        self::assertSame(294600, $s->totalCredited);
        self::assertSame(30000, $s->downPaymentCredited);
        self::assertSame(100000, $s->returns[0]->debit);
    }

    public function testIterateSettlements(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/settlements.response.json'));
        $items = iterator_to_array($this->client()->iterateSettlements('2026-12-31', '2026-12-31'), false);
        self::assertCount(1, $items);
        self::assertSame('du=2026-12-31&au=2026-12-31&page=1&par_page=100', $this->http->last()->getUri()->getQuery());
    }

    public function testCharter(): void
    {
        $this->http->queueJson(200, Fixtures::json('api/charter.response.json'));
        $c = $this->client()->getCharter();

        self::assertSame(self::BASE.'/institution/charte', (string) $this->http->last()->getUri());
        self::assertSame('MEC Horizon', $c->tradeName);
        self::assertSame('#9C4231', $c->primaryColor);
        self::assertNull($c->logoUrl);
    }

    public function testRetriesServerErrorsWithBackoff(): void
    {
        $this->http->queueJson(500, Fixtures::json('errors/internal.json')['body']);
        $this->http->queueJson(503, ['success' => false, 'data' => null, 'error' => ['code' => 'ERREUR_INTERNE', 'message' => 'x']]);
        $this->http->queueJson(201, Fixtures::json('api/request-create.response.json'));

        $result = $this->client()->createRequest('CMD-2026-001542', 300000, 6, [['libelle' => 'x']], 'https://boutique.example/r');

        self::assertCount(3, $this->http->requests);
        self::assertSame([1000, 2000], $this->sleeps);
        $keys = array_map(static fn ($r) => $r->getHeaderLine('Idempotency-Key'), $this->http->requests);
        self::assertCount(1, array_unique($keys), 'the same Idempotency-Key is replayed');
        self::assertSame($keys[0], $result->idempotencyKey);
    }

    public function testServerErrorAfterRetriesIsThrown(): void
    {
        $this->http->queueJson(500, Fixtures::json('errors/internal.json')['body']);
        $this->http->queueJson(500, Fixtures::json('errors/internal.json')['body']);
        $this->expectException(ServerException::class);
        $this->client(maxRetries: 1)->getRequest(self::ID);
    }

    public function testRetriesRateLimitAfterRetryAfter(): void
    {
        $f = Fixtures::json('errors/rate-limit.json');
        $this->http->queueJson(429, $f['body'], $f['headers']);
        $this->http->queueJson(200, Fixtures::json('api/request-get.response.json'));

        $this->client()->getRequest(self::ID);
        self::assertSame([12000], $this->sleeps);
    }

    public function testRateLimitBeyondMaxRetryAfterIsThrown(): void
    {
        $this->http->queueJson(429, Fixtures::json('errors/rate-limit.json')['body'], ['Retry-After' => '3600']);
        try {
            $this->client()->getRequest(self::ID);
            self::fail('expected exception');
        } catch (RateLimitException $e) {
            self::assertSame(3600, $e->getRetryAfter());
        }
        self::assertSame([], $this->sleeps);
    }

    public function testAccessBlockedIsNeverRetried(): void
    {
        $this->http->queueJson(429, ['success' => false, 'data' => null, 'error' => ['code' => 'ACCES_BLOQUE', 'message' => 'x', 'details' => ['reessayer_dans' => 900]]], ['Retry-After' => '900']);
        try {
            $this->client()->getOffers(1000);
            self::fail('expected exception');
        } catch (AccessBlockedException $e) {
            self::assertSame(429, $e->getHttpStatus());
            self::assertSame(900, $e->getRetryAfter());
        }
        self::assertCount(1, $this->http->requests);
    }

    public function testClientErrorsAreNotRetried(): void
    {
        $this->http->queueJson(422, Fixtures::json('errors/validation.json')['body']);
        $this->expectException(ValidationException::class);
        try {
            $this->client()->getOffers(0);
        } finally {
            self::assertCount(1, $this->http->requests);
        }
    }

    public function testNetworkErrorsAreRetriedThenWrapped(): void
    {
        $this->http->queueNetworkError()->queueNetworkError()->queueNetworkError();
        try {
            $this->client()->createRequest('CMD-1', 1000, 6, [['libelle' => 'x']], 'https://boutique.example/r', idempotencyKey: 'cmd-1-attempt-1');
            self::fail('expected exception');
        } catch (TransportException $e) {
            self::assertSame('cmd-1-attempt-1', $e->getIdempotencyKey());
            self::assertSame('transport', $e->kind());
        }
        self::assertCount(3, $this->http->requests);
        self::assertSame([1000, 2000], $this->sleeps);
    }

    public function testNetworkErrorThenSuccess(): void
    {
        $this->http->queueNetworkError()->queueJson(200, Fixtures::json('api/request-get.response.json'));
        self::assertSame(self::ID, $this->client()->getRequest(self::ID)->id);
    }

    public function testNonJsonResponse(): void
    {
        $this->http->queueRaw(200, '<html>proxy</html>', ['Content-Type' => 'text/html']);
        $this->expectException(UnexpectedResponseException::class);
        $this->client()->getCharter();
    }

    public function testNonJsonErrorResponseIsMappedByStatus(): void
    {
        $this->http->queueRaw(502, 'Bad gateway')->queueRaw(502, 'Bad gateway')->queueRaw(502, 'Bad gateway');
        try {
            $this->client()->getCharter();
            self::fail('expected exception');
        } catch (ServerException $e) {
            self::assertSame('HTTP_502', $e->getErrorCode());
        }
    }

    public function testLogsContainNoSecretsNorBodies(): void
    {
        $this->http->queueJson(201, Fixtures::json('api/request-create.response.json'));
        $this->client()->createRequest('CMD-2026-001542', 300000, 6, [['libelle' => 'x']], 'https://boutique.example/r', customer: new Customer(phone: '+22900000000', email: 'ama.koffi@example.com'));
        $this->http->queueJson(409, Fixtures::json('errors/business-rule-cancel.json')['body']);
        try {
            $this->client()->cancelRequest(self::ID);
        } catch (\Stan\CreditCommerce\Errors\BusinessRuleException) {
        }

        $dump = json_encode($this->logger->records, JSON_THROW_ON_ERROR);
        self::assertStringNotContainsString('test-key', $dump);
        self::assertStringNotContainsString('22900000000', $dump);
        self::assertStringNotContainsString('jeton', $dump);
        self::assertStringNotContainsString('example.com', $dump);
        self::assertSame('/commerce/demandes', $this->logger->records[0]['context']['path']);
        self::assertSame(201, $this->logger->records[0]['context']['status']);
        self::assertSame('REGLE_METIER', $this->logger->records[1]['context']['error_code']);
        self::assertSame('annulation_impossible', $this->logger->records[1]['context']['motif']);
    }

    public function testConfigValidation(): void
    {
        try {
            new ClientConfig('http://sig.imf.example/api/externe/v1', 'k');
            self::fail('http must be refused');
        } catch (ConfigurationException) {
        }
        self::assertSame('http://localhost:8000/api/externe/v1', (new ClientConfig('http://localhost:8000/api/externe/v1/', 'k', allowInsecureHttp: true))->baseUrl);
        $this->expectException(ConfigurationException::class);
        new ClientConfig(self::BASE, 'k', language: 'pt');
    }

    public function testConfigNeverDumpsTheKey(): void
    {
        $config = new ClientConfig(self::BASE, '12|abcdefghijklmnopqrstuvwxyz0123456789WXYZ');
        self::assertStringNotContainsString('abcdefghij', print_r($config, true));
        self::assertSame('…WXYZ', $config->maskedKey());
    }

    public function testFromDirectoryEntry(): void
    {
        $entry = DirectoryEntry::fromArray(['installation_id' => 'x:1', 'nom' => 'IMF Exemple', 'api_externe' => self::BASE, 'modules' => ['credit_commerce']]);
        self::assertSame(self::BASE, CreditCommerceClient::fromDirectoryEntry($entry, 'k')->config()->baseUrl);

        $this->expectException(ConfigurationException::class);
        CreditCommerceClient::fromDirectoryEntry(DirectoryEntry::fromArray(['installation_id' => 'y:1', 'nom' => 'Old']), 'k');
    }
}
