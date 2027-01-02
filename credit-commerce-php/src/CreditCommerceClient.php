<?php

declare(strict_types=1);

namespace Stan\CreditCommerce;

use Psr\Http\Client\ClientInterface;
use Psr\Http\Message\RequestFactoryInterface;
use Psr\Http\Message\StreamFactoryInterface;
use Psr\Log\LoggerInterface;
use Stan\CreditCommerce\Directory\DirectoryEntry;
use Stan\CreditCommerce\Errors\ConfigurationException;
use Stan\CreditCommerce\Http\HttpClientFactory;
use Stan\CreditCommerce\Http\Transport;
use Stan\CreditCommerce\Model\Charter;
use Stan\CreditCommerce\Model\CreateRequestResult;
use Stan\CreditCommerce\Model\CreditRequest;
use Stan\CreditCommerce\Model\CreditReturn;
use Stan\CreditCommerce\Model\Customer;
use Stan\CreditCommerce\Model\Dashboard;
use Stan\CreditCommerce\Model\Item;
use Stan\CreditCommerce\Model\OffersResult;
use Stan\CreditCommerce\Model\Page;
use Stan\CreditCommerce\Model\ReturnResult;
use Stan\CreditCommerce\Model\Settlement;
use Stan\CreditCommerce\Status\RequestStatus;

/**
 * Client of the online purchase credit API of ONE IMF (prefix /api/externe/v1, api_externe.md section 8).
 * Server side only: the application key must never reach a browser.
 */
final class CreditCommerceClient
{
    private readonly Transport $transport;

    /** @param (callable(int): void)|null $sleeper milliseconds sleeper, for tests */
    public function __construct(
        private readonly ClientConfig $config,
        ?ClientInterface $httpClient = null,
        ?RequestFactoryInterface $requestFactory = null,
        ?StreamFactoryInterface $streamFactory = null,
        ?LoggerInterface $logger = null,
        ?callable $sleeper = null,
    ) {
        $this->transport = new Transport(
            $config,
            $httpClient ?? HttpClientFactory::client($config->timeout),
            $requestFactory ?? HttpClientFactory::requestFactory(),
            $streamFactory ?? HttpClientFactory::streamFactory(),
            $logger,
            $sleeper,
        );
    }

    /** Shortcut: new CreditCommerceClient(new ClientConfig($baseUrl, $apiKey)). */
    public static function create(string $baseUrl, string $apiKey, ?LoggerInterface $logger = null): self
    {
        return new self(new ClientConfig($baseUrl, $apiKey), logger: $logger);
    }

    /**
     * Client for an IMF of the directory (api_externe field). Compare that address with the one given by the IMF
     * before production (api_externe.md section 18.2).
     */
    public static function fromDirectoryEntry(DirectoryEntry $entry, string $apiKey, ?LoggerInterface $logger = null): self
    {
        if ($entry->externalApiUrl === null) {
            throw new ConfigurationException(sprintf('The IMF "%s" publishes no api_externe address (SIG older than 2.8.0): ask the IMF for it.', $entry->name));
        }

        return self::create($entry->externalApiUrl, $apiKey, $logger);
    }

    public function config(): ClientConfig
    {
        return $this->config;
    }

    /**
     * POST /commerce/offres — offers for an order amount, without any customer data (scope COMMERCE_API.OFFRES).
     *
     * @param int|float   $amount   order amount including taxes (send integers in CFA francs)
     * @param string|null $product  product code (case-insensitive)
     * @param int|null    $duration restrict to this duration in months (1 to 120)
     */
    public function getOffers(int|float $amount, ?string $product = null, ?int $duration = null): OffersResult
    {
        $body = array_filter(['montant' => $amount, 'produit' => $product, 'duree' => $duration], static fn ($v) => $v !== null);

        return OffersResult::fromArray($this->transport->send('POST', '/commerce/offres', body: $body)->dataArray());
    }

    /**
     * POST /commerce/demandes — creates the credit request of an order (scope COMMERCE_API.DEMANDES).
     *
     * An Idempotency-Key is generated when none is given: store $result->idempotencyKey on the payment attempt and
     * reuse it to replay the same creation after a network error (you get the same request, $result->replayed).
     *
     * @param list<Item|array<string, mixed>> $items 1 to 50 items (Item objects or API arrays with libelle...)
     * @param list<string>|null $channels application and/or page (default: both)
     */
    public function createRequest(
        string $orderReference,
        int|float $amount,
        int $duration,
        array $items,
        string $returnUrl,
        ?string $product = null,
        ?array $channels = null,
        ?Customer $customer = null,
        ?string $idempotencyKey = null,
    ): CreateRequestResult {
        $key = $idempotencyKey !== null ? Idempotency::assertValid($idempotencyKey) : Idempotency::generate();
        $body = array_filter([
            'reference_commande' => $orderReference,
            'montant' => $amount,
            'produit' => $product,
            'duree' => $duration,
            'articles' => array_map(static fn ($i) => $i instanceof Item ? $i->toApi() : $i, $items),
            'url_retour' => $returnUrl,
            'canaux' => $channels,
            'client' => $customer?->toApi() ?: null,
        ], static fn ($v) => $v !== null);

        $response = $this->transport->send('POST', '/commerce/demandes', body: $body, idempotencyKey: $key);

        return new CreateRequestResult(CreditRequest::fromArray($response->dataArray()), $key, $response->isReplay());
    }

    /** GET /commerce/demandes/{id} — full state of a request (source of truth; expires it if its delay passed). */
    public function getRequest(string $requestId): CreditRequest
    {
        return CreditRequest::fromArray($this->transport->send('GET', '/commerce/demandes/'.$this->id($requestId))->dataArray());
    }

    /**
     * GET /commerce/demandes — requests of the merchant, most recent first (sandbox included: filter on $sandbox).
     *
     * @param string|RequestStatus|null $status
     * @param string|null $from YYYY-MM-DD, created from this day 00:00
     * @param string|null $to   YYYY-MM-DD, created until this day 23:59:59
     * @param int|null $perPage 1 to 100 (20 by default)
     * @return Page<CreditRequest>
     */
    public function listRequests(
        string|RequestStatus|null $status = null,
        ?string $orderReference = null,
        ?string $from = null,
        ?string $to = null,
        ?int $page = null,
        ?int $perPage = null,
    ): Page {
        $response = $this->transport->send('GET', '/commerce/demandes', [
            'statut' => $status instanceof RequestStatus ? $status->value : $status,
            'reference_commande' => $orderReference,
            'du' => $from,
            'au' => $to,
            'page' => $page,
            'par_page' => $perPage,
        ]);

        return Page::from($response->dataArray(), $response->meta, [CreditRequest::class, 'fromArray']);
    }

    /**
     * Iterates over every request matching the filters, page after page.
     *
     * @return \Generator<int, CreditRequest>
     */
    public function iterateRequests(
        string|RequestStatus|null $status = null,
        ?string $orderReference = null,
        ?string $from = null,
        ?string $to = null,
        int $perPage = 100,
    ): \Generator {
        $page = 1;
        do {
            $result = $this->listRequests($status, $orderReference, $from, $to, $page, $perPage);
            foreach ($result->items as $item) {
                yield $item;
            }
            $page++;
        } while ($result->hasNextPage());
    }

    /**
     * POST /commerce/demandes/{id}/annulation — cancels before disbursement (en_attente_client, en_attente_adhesion,
     * accord_client, en_etude, approuvee, echec_deblocage). A request already cancelled returns its state.
     * The Idempotency-Key is required but not stored by the server; one is generated when none is given.
     */
    public function cancelRequest(string $requestId, ?string $reason = null, ?string $idempotencyKey = null): CreditRequest
    {
        $key = $idempotencyKey !== null ? Idempotency::assertValid($idempotencyKey) : Idempotency::generate();
        $body = $reason !== null ? ['motif' => $reason] : [];

        return CreditRequest::fromArray($this->transport->send('POST', '/commerce/demandes/'.$this->id($requestId).'/annulation', body: $body, idempotencyKey: $key)->dataArray());
    }

    /**
     * POST /commerce/demandes/{id}/retour — full (amount null) or partial return after disbursement
     * (scope COMMERCE_API.RETOURS). Use a stable key per shop refund, e.g. "retour-<order>-<refund id>".
     */
    public function createReturn(string $requestId, string $reason, int|float|null $amount = null, ?string $idempotencyKey = null): ReturnResult
    {
        $key = $idempotencyKey !== null ? Idempotency::assertValid($idempotencyKey) : Idempotency::generate();
        $body = array_filter(['montant' => $amount, 'motif' => $reason], static fn ($v) => $v !== null);
        $response = $this->transport->send('POST', '/commerce/demandes/'.$this->id($requestId).'/retour', body: $body, idempotencyKey: $key);
        $data = $response->dataArray();

        return new ReturnResult(
            CreditRequest::fromArray(is_array($data['demande'] ?? null) ? $data['demande'] : []),
            CreditReturn::fromArray(is_array($data['retour'] ?? null) ? $data['retour'] : []),
            $key,
            $response->isReplay(),
        );
    }

    /**
     * GET /commerce/tableau-de-bord — aggregates of the period. Default: last 30 days. The period covers 367 days at
     * most: beyond a 366-day gap between $from and $to, the server pulls $from back to $to - 365 days (read the period
     * actually used in $dashboard->from / $dashboard->to).
     *
     * @param string|null $from YYYY-MM-DD
     * @param string|null $to   YYYY-MM-DD
     */
    public function getDashboard(?string $from = null, ?string $to = null): Dashboard
    {
        return Dashboard::fromArray($this->transport->send('GET', '/commerce/tableau-de-bord', ['du' => $from, 'au' => $to])->dataArray());
    }

    /**
     * GET /commerce/reglements — requests disbursed in the period (sandbox excluded), for reconciliation.
     *
     * @return Page<Settlement>
     */
    public function listSettlements(?string $from = null, ?string $to = null, ?int $page = null, ?int $perPage = null): Page
    {
        $response = $this->transport->send('GET', '/commerce/reglements', ['du' => $from, 'au' => $to, 'page' => $page, 'par_page' => $perPage]);

        return Page::from($response->dataArray(), $response->meta, [Settlement::class, 'fromArray']);
    }

    /** @return \Generator<int, Settlement> */
    public function iterateSettlements(?string $from = null, ?string $to = null, int $perPage = 100): \Generator
    {
        $page = 1;
        do {
            $result = $this->listSettlements($from, $to, $page, $perPage);
            foreach ($result->items as $item) {
                yield $item;
            }
            $page++;
        } while ($result->hasNextPage());
    }

    /** GET /institution/charte — brand charter of the IMF of the application (key only, no scope). */
    public function getCharter(): Charter
    {
        return Charter::fromArray($this->transport->send('GET', '/institution/charte')->dataArray());
    }

    private function id(string $requestId): string
    {
        // The API answers 404 for any non-UUID identifier; encode to keep the path intact whatever the input.
        return rawurlencode($requestId);
    }
}
