<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('smart_scan_items', function (Blueprint $table) {
            $table->decimal('retail_price', 12, 2)->nullable();
        });

        Schema::table('inventory_batches', function (Blueprint $table) {
            $table->decimal('cost_price', 12, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('inventory_batches', function (Blueprint $table) {
            $table->dropColumn('cost_price');
        });

        Schema::table('smart_scan_items', function (Blueprint $table) {
            $table->dropColumn('retail_price');
        });
    }
};
