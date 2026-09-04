<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (!Schema::hasColumn('order_items', 'is_prepared')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->boolean('is_prepared')->default(false);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('order_items', 'is_prepared')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->dropColumn('is_prepared');
            });
        }
    }
};
