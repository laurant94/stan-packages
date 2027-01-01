<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Http;

/**
 * Decoded successful response.
 *
 * @internal
 */
final class ApiResponse
{
    /**
     * @param array<string, string> $headers lower-case names
     * @param array<array-key, mixed> $meta
     */
    public function __construct(
        public readonly int $status,
        public readonly array $headers,
        public readonly mixed $data,
        public readonly array $meta,
    ) {
    }

    /** @return array<array-key, mixed> */
    public function dataArray(): array
    {
        return is_array($this->data) ? $this->data : [];
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }

    public function isReplay(): bool
    {
        return strtolower((string) $this->header('Idempotent-Replay')) === 'true';
    }
}
