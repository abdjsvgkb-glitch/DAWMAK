<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;

class DatabaseBackup extends Command
{
    protected $signature = 'db:backup
        {--keep=14 : عدد النسخ الاحتياطية التي يتم الاحتفاظ بها (rotacja)}
        {--encrypt=1 : تشفير النسخة بـ AES-256-CBC باستخدام BACKUP_ENCRYPTION_KEY أو مفتاح التطبيق}
        {--restore= : مسار ملف نسخة للاسترجاع (اختياري)}';

    protected $description = 'إنشاء نسخة احتياطية لقاعدة البيانات الحالية مع تشفير واحتفاظ بعدد محدد من النسخ';

    private function backupFolder(): string
    {
        return env('DAWMAK_BACKUP_DIR', storage_path('app/backups'));
    }

    public function handle(): int
    {
        if ($path = $this->option('restore')) {
            return $this->restore($path);
        }

        $this->info('بدء إنشاء النسخة الاحتياطية…');

        $folder = $this->backupFolder();
        File::ensureDirectoryExists($folder);

        $connection = config('database.default');
        $timestamp = now()->format('Y-m-d_His');
        $rawName = "dawmak-backup_{$timestamp}.{$connection}";
        $rawPath = $folder . DIRECTORY_SEPARATOR . $rawName;
        $finalPath = $folder . DIRECTORY_SEPARATOR . "dawmak-backup_{$timestamp}.enc";;

        try {
            $this->createRawDump($connection, $rawPath);
        } catch (\Throwable $e) {
            $this->error('فشل إنشاء الـ dump: ' . $e->getMessage());

            return self::FAILURE;
        }

        $this->line('تم إنشاء الـ dump الأولي (' . round(filesize($rawPath) / 1024) . ' KB).');

        try {
            $this->encryptFile($rawPath, $finalPath);
        } catch (\Throwable $e) {
            $this->error('فشل تشفير النسخة: ' . $e->getMessage());
            File::delete($rawPath);

            return self::FAILURE;
        }

        File::delete($rawPath);

        $removed = $this->rotate($folder, (int) $this->option('keep'));

        $this->info('تم إنشاء النسخة بنجاح: ' . basename($finalPath));
        $this->info('الاحتفاظ: ' . $this->option('keep') . ' نسخة يُحذف منها ' . $removed . ' قديمة.');

        return self::SUCCESS;
    }

    private function createRawDump(string $connection, string $path): void
    {
        if ($connection === 'sqlite') {
            $dbPath = config('database.connections.sqlite.database');
            if (!is_string($dbPath) || !is_file($dbPath)) {
                throw new \RuntimeException("ملف SQLite غير موجود: {$dbPath}");
            }

            File::copy($dbPath, $path);

            return;
        }

        if ($connection === 'pgsql') {
            $pgDump = env('PGDUMP_PATH', 'pg_dump');
            $command = sprintf(
                '%s --host=%s --port=%s --username=%s --dbname=%s --format=plain --no-owner --file=%s 2>&1',
                escapeshellarg($pgDump),
                escapeshellarg(config('database.connections.pgsql.host')),
                escapeshellarg((string) config('database.connections.pgsql.port')),
                escapeshellarg(config('database.connections.pgsql.username')),
                escapeshellarg(config('database.connections.pgsql.database')),
                escapeshellarg($path)
            );

            $envVars = ['PGPASSWORD' => config('database.connections.pgsql.password')];
            $output = [];
            $resultCode = 0;
            $output = $this->runShellCapture($command, $envVars, $resultCode);

            if ($resultCode !== 0) {
                throw new \RuntimeException(implode("\n", array_slice($output, -10)));
            }

            return;
        }

        throw new \RuntimeException("اتصال قاعدة البيانات «{$connection}» غير مدعوم للنسخ الاحتياطي.");
    }

    private function runShellCapture(string $command, array $envVars, int &$resultCode): array
    {
        $merged = array_merge($_ENV, getenv(), $envVars);
        $output = [];
        $finalCommand = $command;
        foreach ($merged as $key => $value) {
            if (is_string($value)) {
                $finalCommand = "$key=" . escapeshellarg($value) . " $finalCommand";
            }
        }

        exec($finalCommand . ' 2>&1', $output, $resultCode);

        return $output;
    }

    private function encryptFile(string $source, string $target): void
    {
        $key = $this->backupKey();
        $iv = random_bytes(16);
        $data = file_get_contents($source);
        $cipher = openssl_encrypt($data, 'aes-256-cbc', $key, OPENSSL_RAW_DATA, $iv);
        if ($cipher === false) {
            throw new \RuntimeException('openssl_encrypt فشل');
        }

        file_put_contents($target, 'DAWMAK-BACKUP-1' . base64_encode($iv) . ':' . base64_encode($cipher));
        unset($data);
    }

    private function decryptFile(string $source): string
    {
        $content = file_get_contents($source);
        $header = 'DAWMAK-BACKUP-1';
        if (!str_starts_with($content, $header)) {
            return $content;
        }

        $payload = substr($content, strlen($header));
        [$ivB64, $cipherB64] = explode(':', $payload, 2);
        $plain = openssl_decrypt(base64_decode($cipherB64), 'aes-256-cbc', $this->backupKey(), OPENSSL_RAW_DATA, base64_decode($ivB64));
        if ($plain === false) {
            throw new \RuntimeException('فشل فك تشفير النسخة — تأكد من BACKUP_ENCRYPTION_KEY الصحيح.');
        }

        return $plain;
    }

    private function backupKey(): string
    {
        $key = env('BACKUP_ENCRYPTION_KEY', config('app.key'));

        // normalize to a 32-byte key (aes-256)
        return substr(hash('sha256', (string) $key, true), 0, 32);
    }

    private function restore(string $file): int
    {
        $folder = $this->backupFolder();
        $path = File::exists($file) ? $file : $folder . DIRECTORY_SEPARATOR . $file;
        if (!File::exists($path)) {
            $this->error('ملف النسخة غير موجود: ' . $path);

            return self::FAILURE;
        }

        $connection = config('database.default');

        try {
            $data = $this->decryptFile($path);
        } catch (\Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $tmp = tempnam(sys_get_temp_dir(), 'dawmak-restore-');
        file_put_contents($tmp, $data);

        try {
            if ($connection === 'sqlite') {
                $dbPath = config('database.connections.sqlite.database');
                File::copy($tmp, $dbPath);
                $this->info('تم استرجاع قاعدة SQLite بنجاح من: ' . basename($path));
            } elseif ($connection === 'pgsql') {
                $psql = env('PSQL_PATH', 'psql');
                $command = sprintf(
                    '%s --host=%s --port=%s --username=%s --dbname=%s --file=%s 2>&1',
                    escapeshellarg($psql),
                    escapeshellarg(config('database.connections.pgsql.host')),
                    escapeshellarg((string) config('database.connections.pgsql.port')),
                    escapeshellarg(config('database.connections.pgsql.username')),
                    escapeshellarg(config('database.connections.pgsql.database')),
                    escapeshellarg($tmp)
                );
                $code = 0;
                $this->runShellCapture($command, ['PGPASSWORD' => config('database.connections.pgsql.password')], $code);

                if ($code !== 0) {
                    throw new \RuntimeException('psql فشل أثناء الاسترجاع.');
                }

                $this->info('تم استرجاع قاعدة PostgreSQL بنجاح من: ' . basename($path));
            } else {
                $this->error('اتصال قاعدة البيانات «' . $connection . '» غير مدعوم للاسترجاع.');
                @unlink($tmp);

                return self::FAILURE;
            }
        } catch (\Throwable $e) {
            $this->error('فشل الاسترجاع: ' . $e->getMessage());
            @unlink($tmp);

            return self::FAILURE;
        }

        @unlink($tmp);

        return self::SUCCESS;
    }

    private function rotate(string $folder, int $keep): int
    {
        $files = File::glob($folder . DIRECTORY_SEPARATOR . 'dawmak-backup_*.enc');
        if ($files === false) {
            return 0;
        }

        sort($files);
        $excess = max(0, count($files) - $keep);
        foreach (array_slice($files, 0, $excess) as $old) {
            File::delete($old);
        }

        return $excess;
    }
}