<?php

namespace Tests\Feature;

use App\Console\Commands\DatabaseBackup;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

class DatabaseBackupTest extends TestCase
{
    public function test_backup_encrypts_then_restores_sqlite_roundtrip(): void
    {
        $tmpDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'dawmak-backup-test-' . uniqid();
        File::ensureDirectoryExists($tmpDir);
        $backupDir = $tmpDir . DIRECTORY_SEPARATOR . 'backups';

        $src = $tmpDir . DIRECTORY_SEPARATOR . 'source.sqlite';
        File::put($src, 'SENTINEL-RAW-DB-BYTES');

        putenv('DAWMAK_BACKUP_DIR=' . $backupDir);
        Config::set('database.default', 'sqlite');
        Config::set('database.connections.sqlite.database', $src);

        // 1) Create the backup.
        $exit = $this->artisan('db:backup', ['--keep' => 5])
            ->run();
        $this->assertSame(0, $exit, 'أمر النسخ الاحتياطي يجب أن ينجح.');

        $files = glob($backupDir . DIRECTORY_SEPARATOR . 'dawmak-backup_*.enc') ?: [];
        $this->assertCount(1, $files, 'يجب إنتاج نسخة مشفّرة واحدة.');
        $backupFile = $files[0];

        $payload = (string) File::get($backupFile);
        $this->assertStringStartsWith('DAWMAK-BACKUP-1', $payload, 'النسخة يجب أن تكون مشفّرة.');
        $this->assertStringNotContainsString('SENTINEL', $payload, 'المحتوى يجب ألا يظهر كنص صريح.');

        // 2) Corrupt the live database, then restore from the backup file.
        File::put($src, 'TAMPERED-DB-BYTES');

        $exit = $this->artisan('db:backup', ['--restore' => $backupFile])
            ->run();
        $this->assertSame(0, $exit, 'أمر الاسترجاع يجب أن ينجح.');

        $this->assertSame('SENTINEL-RAW-DB-BYTES', (string) File::get($src));

        // Cleanup
        File::deleteDirectory($tmpDir);
        putenv('DAWMAK_BACKUP_DIR');
    }

    public function test_rotate_removes_oldest_backups_beyond_keep(): void
    {
        $tmpDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'dawmak-rotate-test-' . uniqid();
        $backupDir = $tmpDir . DIRECTORY_SEPARATOR . 'backups';
        File::ensureDirectoryExists($backupDir);

        foreach (['01', '02', '03', '04', '05'] as $seq) {
            File::put($backupDir . DIRECTORY_SEPARATOR . "dawmak-backup_2026-01-0{$seq}_000000.enc", 'x');
        }

        $command = new DatabaseBackup();
        $ref = new \ReflectionMethod($command, 'rotate');

        // Sneak a keep that keeps only the 3 newest.
        $last3 = array_slice(
            glob($backupDir . DIRECTORY_SEPARATOR . 'dawmak-backup_*.enc') ?: [],
            -3,
        );
        $ref->invoke($command, $backupDir, 3);

        foreach ($last3 as $survivor) {
            $this->assertFileExists($survivor);
        }
        $this->assertCount(3, glob($backupDir . DIRECTORY_SEPARATOR . 'dawmak-backup_*.enc') ?: []);

        File::deleteDirectory($tmpDir);
        putenv('DAWMAK_BACKUP_DIR');
    }
}