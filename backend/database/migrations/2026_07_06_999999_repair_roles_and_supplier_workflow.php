<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();

        if (Schema::hasTable('users') && Schema::hasColumn('users', 'role')) {
            if ($driver === 'mysql') {
                DB::statement("ALTER TABLE users MODIFY role VARCHAR(50) NOT NULL DEFAULT 'pharmacy'");
            } elseif ($driver === 'sqlite') {
                $this->repairSqliteUsersRoleConstraint();
            } else {
                Schema::table('users', function (Blueprint $table) {
                    $table->string('role', 50)->default('pharmacy')->change();
                });
            }

            DB::table('users')
                ->whereIn('role', ['مجهز', 'المجهز'])
                ->update(['role' => 'supplier']);

            DB::table('users')
                ->whereIn('role', ['كاشير', 'كاشير مبيعات'])
                ->update(['role' => 'cashier']);
        }

        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (!Schema::hasColumn('orders', 'supplier_id')) {
                    $table->unsignedBigInteger('supplier_id')->nullable()->after('drug_store_id');
                }

                if (!Schema::hasColumn('orders', 'cashier_id')) {
                    $table->unsignedBigInteger('cashier_id')->nullable()->after('supplier_id');
                }

                if (!Schema::hasColumn('orders', 'supplier_started_at')) {
                    $table->timestamp('supplier_started_at')->nullable()->after('cashier_id');
                }

                if (!Schema::hasColumn('orders', 'supplier_completed_at')) {
                    $table->timestamp('supplier_completed_at')->nullable()->after('supplier_started_at');
                }
            });
        }

        if (Schema::hasTable('order_items') && !Schema::hasColumn('order_items', 'is_prepared')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->boolean('is_prepared')->default(false)->after('is_bonus');
            });
        }
    }

    public function down(): void
    {
        // Repair migration is intentionally not destructive.
    }

    private function repairSqliteUsersRoleConstraint(): void
    {
        $row = DB::selectOne("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'");
        $sql = (string) ($row->sql ?? '');

        if (!str_contains($sql, 'CHECK') || !str_contains($sql, 'role')) {
            return;
        }

        DB::statement('PRAGMA foreign_keys=OFF');
        DB::beginTransaction();

        try {
            DB::statement('ALTER TABLE users RENAME TO users_old_role_repair');
            DB::statement('DROP INDEX IF EXISTS users_email_unique');
            DB::statement("CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                name VARCHAR NOT NULL,
                email VARCHAR NOT NULL,
                email_verified_at DATETIME NULL,
                password VARCHAR NOT NULL,
                role VARCHAR NOT NULL DEFAULT 'pharmacy',
                remember_token VARCHAR NULL,
                created_at DATETIME NULL,
                updated_at DATETIME NULL,
                store_name VARCHAR NULL,
                store_color VARCHAR NOT NULL DEFAULT '#D97706',
                min_order_amount NUMERIC NOT NULL DEFAULT 0,
                store_banner_url VARCHAR NULL
            )");
            DB::statement("INSERT INTO users (
                id, name, email, email_verified_at, password, role, remember_token,
                created_at, updated_at, store_name, store_color, min_order_amount, store_banner_url
            )
            SELECT
                id, name, email, email_verified_at, password, role, remember_token,
                created_at, updated_at, store_name, store_color, min_order_amount, store_banner_url
            FROM users_old_role_repair");
            DB::statement('CREATE UNIQUE INDEX users_email_unique ON users (email)');
            DB::statement('DROP TABLE users_old_role_repair');
            DB::commit();
        } catch (Throwable $e) {
            DB::rollBack();
            throw $e;
        } finally {
            DB::statement('PRAGMA foreign_keys=ON');
        }
    }
};
