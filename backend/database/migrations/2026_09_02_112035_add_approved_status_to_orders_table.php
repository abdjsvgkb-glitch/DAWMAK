<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'status')) {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement('ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check');
                DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN ('pending', 'approved', 'accepted', 'rejected', 'preparing', 'completed', 'returned'))");
                return;
            }

            Schema::table('orders', function (Blueprint $table) {
                $table->enum('status', ['pending', 'approved', 'accepted', 'rejected', 'preparing', 'completed', 'returned'])->default('pending')->change();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'status')) {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement('ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check');
                DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN ('pending', 'accepted', 'rejected', 'preparing', 'completed', 'returned'))");
                return;
            }

            Schema::table('orders', function (Blueprint $table) {
                $table->enum('status', ['pending', 'accepted', 'rejected', 'preparing', 'completed', 'returned'])->default('pending')->change();
            });
        }
    }
};
