<?php

declare(strict_types=1);

namespace Stan\CreditCommerce\Webhook;

use Stan\CreditCommerce\Errors\ConfigurationException;

/**
 * ATOMIC replay store on a database table with a primary key (MySQL / MariaDB, PostgreSQL, SQLite): the claim is a
 * single INSERT that either creates the row (first delivery: true) or is ignored because the key exists (duplicate:
 * false), so two concurrent deliveries of the same event can never both be processed.
 *
 * Table (same SQL on the three engines; createTable() runs it):
 *
 *   CREATE TABLE IF NOT EXISTS stan_cc_webhook_events (
 *       event_key  CHAR(64) NOT NULL PRIMARY KEY,  -- sha256 of the X-Event-Id
 *       expires_at BIGINT   NOT NULL               -- Unix time
 *   );
 *
 * Expired rows are taken over by a conditional UPDATE (still atomic) and can be removed with purgeExpired() (cron).
 * The PDO connection should use PDO::ERRMODE_EXCEPTION (the default since PHP 8.0).
 */
final class PdoReplayStore implements ReplayStore
{
    public const DEFAULT_TABLE = 'stan_cc_webhook_events';

    private readonly string $table;
    /** @var \Closure(): int */
    private readonly \Closure $clock;

    /** @param (\Closure(): int)|null $clock */
    public function __construct(private readonly \PDO $pdo, string $table = self::DEFAULT_TABLE, ?\Closure $clock = null)
    {
        if (preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,62}(\.[A-Za-z_][A-Za-z0-9_]{0,62})?$/', $table) !== 1) {
            throw new ConfigurationException('Invalid replay table name.');
        }
        $this->table = $table;
        $this->clock = $clock ?? static fn (): int => time();
    }

    /** SQL creating the table (portable: MySQL / MariaDB, PostgreSQL, SQLite). */
    public static function createTableSql(string $table = self::DEFAULT_TABLE): string
    {
        return 'CREATE TABLE IF NOT EXISTS '.$table.' (event_key CHAR(64) NOT NULL PRIMARY KEY, expires_at BIGINT NOT NULL)';
    }

    /** Creates the table when missing (or run createTableSql() in your migrations). */
    public function createTable(): void
    {
        $this->pdo->exec(self::createTableSql($this->table));
    }

    public function claim(string $eventId, int $ttlSeconds): bool
    {
        $key = hash('sha256', $eventId);
        $now = ($this->clock)();
        $expires = $now + max(1, $ttlSeconds);

        $insert = $this->pdo->prepare($this->insertSql());
        if ($insert === false || ! $insert->execute([$key, $expires])) {
            throw new \RuntimeException('Replay store: INSERT failed.');
        }
        if ($insert->rowCount() === 1) {
            return true;
        }

        // The key exists: take it over only if it has expired (one UPDATE, atomic).
        $update = $this->pdo->prepare('UPDATE '.$this->table.' SET expires_at = ? WHERE event_key = ? AND expires_at <= ?');
        if ($update === false || ! $update->execute([$expires, $key, $now])) {
            throw new \RuntimeException('Replay store: UPDATE failed.');
        }

        return $update->rowCount() === 1;
    }

    /** Deletes the expired rows; returns how many were deleted. */
    public function purgeExpired(): int
    {
        $delete = $this->pdo->prepare('DELETE FROM '.$this->table.' WHERE expires_at <= ?');
        if ($delete === false || ! $delete->execute([($this->clock)()])) {
            throw new \RuntimeException('Replay store: DELETE failed.');
        }

        return $delete->rowCount();
    }

    /** Insert that ignores a duplicate key without raising an error (which would abort a PostgreSQL transaction). */
    private function insertSql(): string
    {
        $columns = ' (event_key, expires_at) VALUES (?, ?)';

        return match ($this->pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)) {
            'mysql' => 'INSERT IGNORE INTO '.$this->table.$columns,
            'sqlite' => 'INSERT OR IGNORE INTO '.$this->table.$columns,
            'pgsql' => 'INSERT INTO '.$this->table.$columns.' ON CONFLICT (event_key) DO NOTHING',
            default => throw new ConfigurationException('PdoReplayStore supports the mysql, pgsql and sqlite PDO drivers.'),
        };
    }
}
