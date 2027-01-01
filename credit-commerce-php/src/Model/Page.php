<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Model;

use Stan\CreditCommerce\Support\Data;

/**
 * One page of a paginated list: meta = {page, par_page, total, pages}.
 *
 * @template T
 */
final class Page
{
    /**
     * @param list<T> $items
     */
    public function __construct(
        public readonly array $items,
        public readonly int $page,
        public readonly int $perPage,
        public readonly int $total,
        public readonly int $pages,
    ) {
    }

    /**
     * @template U
     * @param array<array-key, mixed> $data list payload
     * @param array<array-key, mixed> $meta
     * @param callable(array<array-key, mixed>): U $factory
     * @return Page<U>
     */
    public static function from(array $data, array $meta, callable $factory): self
    {
        $items = [];
        foreach ($data as $item) {
            if (is_array($item)) {
                $items[] = $factory($item);
            }
        }

        return new self($items, Data::nint($meta, 'page') ?? 1, Data::nint($meta, 'par_page') ?? count($items), Data::nint($meta, 'total') ?? count($items), Data::nint($meta, 'pages') ?? 1);
    }

    public function hasNextPage(): bool
    {
        return $this->page < $this->pages;
    }
}
