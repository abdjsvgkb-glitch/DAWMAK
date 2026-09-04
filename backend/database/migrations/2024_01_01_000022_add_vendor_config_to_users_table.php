<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'store_name')) {
                $table->string('store_name')->nullable();
            }
            if (!Schema::hasColumn('users', 'store_color')) {
                $table->string('store_color')->default('#D97706');
            }
            if (!Schema::hasColumn('users', 'min_order_amount')) {
                $table->decimal('min_order_amount', 10, 2)->default(0);
            }
            if (!Schema::hasColumn('users', 'store_banner_url')) {
                $table->string('store_banner_url')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'store_name')) {
                $table->dropColumn('store_name');
            }
            if (Schema::hasColumn('users', 'store_color')) {
                $table->dropColumn('store_color');
            }
            if (Schema::hasColumn('users', 'min_order_amount')) {
                $table->dropColumn('min_order_amount');
            }
            if (Schema::hasColumn('users', 'store_banner_url')) {
                $table->dropColumn('store_banner_url');
            }
        });
    }
};
