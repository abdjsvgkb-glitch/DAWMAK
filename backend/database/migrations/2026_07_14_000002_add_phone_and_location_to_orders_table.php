<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (!Schema::hasColumn('orders', 'customer_phone')) {
                    $table->string('customer_phone', 50)->nullable()->after('customer_name');
                }
                if (!Schema::hasColumn('orders', 'customer_location')) {
                    $table->string('customer_location')->nullable()->after('customer_phone');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (Schema::hasColumn('orders', 'customer_location')) {
                    $table->dropColumn('customer_location');
                }
                if (Schema::hasColumn('orders', 'customer_phone')) {
                    $table->dropColumn('customer_phone');
                }
            });
        }
    }
};
