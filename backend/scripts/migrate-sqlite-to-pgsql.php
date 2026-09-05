<?php

declare(strict_types=1);

/**
 * One-shot data migration: SQLite (product DB) -> PostgreSQL (dawmak).
 *
 * Preserves original primary keys and resets PG sequences to match.
 * Expects the PG schema to already exist (php artisan migrate:fresh --force).
 * Usage: php scripts/migrate-sqlite-to-pgsql.php [sqlite-path]
 */

$sqlitePath = $argv[1] ?? dirname(__DIR__) . '/database/database.sqlite';

if (!is_file($sqlitePath)) {
    fwrite(STDERR, "Source database not found: {$sqlitePath}\n");
    exit(1);
}

$envFile = dirname(__DIR__) . '/.env';
$cfg = [];
foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) {
        continue;
    }
    [$k, $v] = explode('=', $line, 2);
    $cfg[trim($k)] = trim($v);
}

$host = $cfg['DB_HOST'] ?? '127.0.0.1';
$port = $cfg['DB_PORT'] ?? '55432';
$name = $cfg['DB_DATABASE'] ?? 'dawmak';
$user = $cfg['DB_USERNAME'] ?? 'postgres';
$pass = $cfg['DB_PASSWORD'] ?? '';

$src = new PDO('sqlite:' . $sqlitePath);
$src->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$dst = new PDO("pgsql:host={$host};port={$port};dbname={$name}", $user, $pass);
$dst->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$dst->exec("SET session_replication_role = 'replica'");

$pgTables = $dst->query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")->fetchAll(PDO::FETCH_COLUMN);
foreach ($pgTables as $pgTable) {
    if ($pgTable !== 'migrations') {
        $dst->exec('TRUNCATE "' . $pgTable . '" CASCADE');
    }
}

$tables = $src->query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'migrations' ORDER BY name"
)->fetchAll(PDO::FETCH_COLUMN);

$grandTotal = 0;
foreach ($tables as $table) {
    $cols = [];
    foreach ($src->query("PRAGMA table_info(\"{$table}\")") as $row) {
        $cols[] = $row['name'];
    }

    $colList = implode(',', array_map(fn ($c) => "\"{$c}\"", $cols));
    $placeholders = implode(',', array_fill(0, count($cols), '?'));
    $stmt = $dst->prepare("INSERT INTO \"{$table}\" ({$colList}) VALUES ({$placeholders})");

    $cnt = 0;
    foreach ($src->query("SELECT * FROM \"{$table}\"") as $row) {
        $values = [];
        foreach ($cols as $c) {
            $values[] = $row[$c];
        }
        $stmt->execute($values);
        $cnt++;
    }

    $grandTotal += $cnt;
    printf("%-32s %d\n", $table, $cnt);
}

$sequences = $dst->query(
    "SELECT c.relname AS tbl, pg_get_serial_sequence(c.oid::regclass::text, a.attname::text) AS seq
     FROM pg_class c
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE c.relkind = 'r' AND pg_get_serial_sequence(c.oid::regclass::text, a.attname::text) IS NOT NULL AND EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.oid AND x.attname = 'id')"
)->fetchAll(PDO::FETCH_ASSOC);

foreach ($sequences as $s) {
    if (!$s['seq']) {
        continue;
    }
    $q = "SELECT setval('" . $s['seq'] . "', COALESCE((SELECT MAX(\"id\") FROM \"" . $s['tbl'] . "\"), 1))";
    $dst->exec($q);
}

$dst->exec("SET session_replication_role = 'origin'");
printf("TOTAL IMPORTED %d rows across %d tables\n", $grandTotal, count($tables));