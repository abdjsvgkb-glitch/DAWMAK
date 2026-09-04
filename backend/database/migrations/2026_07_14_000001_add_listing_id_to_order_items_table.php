<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('order_items') && !Schema::hasColumn('order_items', 'listing_id')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->unsignedBigInteger('listing_id')->nullable()->after('order_id');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('order_items') && Schema::hasColumn('order_items', 'listing_id')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->dropColumn('listing_id');
            });
        }
    }
};
