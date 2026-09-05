<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'status')) {
            DB::table('orders')->whereIn('status', ['assigned', 'delivered'])->update(['status' => 'completed']);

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

    public function down(): void
    {
        if (Schema::hasTable('orders') && Schema::hasColumn('orders', 'status')) {
            DB::table('orders')->where('status', 'returned')->update(['status' => 'completed']);
            DB::table('orders')->where('status', 'accepted')->update(['status' => 'pending']);
            DB::table('orders')->where('status', 'rejected')->update(['status' => 'pending']);

            if (DB::getDriverName() === 'pgsql') {
                DB::statement('ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check');
                DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN ('pending', 'preparing', 'completed'))");
                return;
            }

            Schema::table('orders', function (Blueprint $table) {
                $table->enum('status', ['pending', 'preparing', 'completed'])->default('pending')->change();
            });
        }
    }
};
