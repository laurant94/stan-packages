<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Directory;

/**
 * Verified content of the directory.
 */
final class Directory
{
    /** @param list<DirectoryEntry> $entries */
    public function __construct(
        public readonly string $kid,
        public readonly ?string $issuedAt,
        public readonly ?string $validUntil,
        /** Minimum version of the members' mobile app (not relevant for shops). */
        public readonly ?string $minimumVersion,
        public readonly array $entries,
    ) {
    }

    /**
     * Active IMFs offering the online purchase credit (api_externe.md section 3.5). An IMF absent from this list may
     * still offer it (SIG older than 2.8.0, or members' app not opened): ask the IMF.
     *
     * @return list<DirectoryEntry>
     */
    public function creditCommerceImfs(): array
    {
        return array_values(array_filter($this->entries, static fn (DirectoryEntry $e) => $e->isActive() && $e->offersCreditCommerce()));
    }

    public function find(string $id): ?DirectoryEntry
    {
        foreach ($this->entries as $entry) {
            if ($entry->id === $id) {
                return $entry;
            }
        }

        return null;
    }
}
