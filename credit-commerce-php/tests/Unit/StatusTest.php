<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Tests\Unit;

use PHPUnit\Framework\TestCase;
use Stan\CreditCommerce\Idempotency;
use Stan\CreditCommerce\Status\RequestStatus;
use Stan\CreditCommerce\Status\ShopOrderState;
use Stan\CreditCommerce\Tests\Support\Fixtures;

final class StatusTest extends TestCase
{
    public function testEnumMatchesSharedStatusTable(): void
    {
        $spec = Fixtures::json('statuses.json');
        self::assertSame(array_keys($spec['statuses']), array_map(static fn (RequestStatus $s) => $s->value, RequestStatus::cases()));

        foreach ($spec['statuses'] as $value => $expected) {
            $status = RequestStatus::from($value);
            self::assertSame($expected['final'], $status->isFinal(), $value.' final');
            self::assertSame($expected['refused'], $status->isRefused(), $value.' refused');
            self::assertSame($expected['cancellable'], $status->canCancel(), $value.' cancellable');
            self::assertSame($expected['returnable'], $status->canReturn(), $value.' returnable');
            self::assertSame($expected['event'], $status->event(), $value.' event');
            self::assertSame($expected['shop_state'], $status->shopState(false)->value, $value.' shop state');
            self::assertSame($expected['shop_state_if_delivery_authorized'] ?? $expected['shop_state'], $status->shopState(true)->value, $value.' shop state (delivery authorized)');
        }
    }

    public function testShopStatesMatchSharedTable(): void
    {
        $spec = Fixtures::json('statuses.json')['shop_states'];
        self::assertSame(array_keys($spec), array_map(static fn (ShopOrderState $s) => $s->value, ShopOrderState::cases()));
        foreach ($spec as $value => $expected) {
            $state = ShopOrderState::from($value);
            self::assertSame($expected['woocommerce'], $state->woocommerce(), $value);
            self::assertSame($expected['prestashop'], $state->prestashop(), $value);
            self::assertSame($expected['shopify'], $state->shopify(), $value);
            self::assertSame($expected['action'], $state->action(), $value);
        }
    }

    public function testUnknownStatusIsNotFinal(): void
    {
        self::assertFalse(RequestStatus::isFinalValue('statut_futur'));
        self::assertTrue(RequestStatus::isFinalValue('expiree'));
    }

    public function testIdempotencyKeys(): void
    {
        $key = Idempotency::generate();
        self::assertMatchesRegularExpression('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $key);
        self::assertNotSame($key, Idempotency::generate());
        self::assertTrue(Idempotency::isValid('cmd-1542-essai-1'));
        self::assertTrue(Idempotency::isValid('a.b_c:d-e'));
        self::assertFalse(Idempotency::isValid('short'));
        self::assertFalse(Idempotency::isValid(str_repeat('a', 101)));
        self::assertFalse(Idempotency::isValid('with space 123'));
        self::assertFalse(Idempotency::isValid('accentué-12345'));
    }
}
