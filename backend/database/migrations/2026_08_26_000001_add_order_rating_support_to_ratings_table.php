<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ratings', function (Blueprint $table) {
            if (!Schema::hasColumn('ratings', 'order_id')) {
                $table->foreignId('order_id')->nullable()->after('user_id')->constrained('orders')->onDelete('cascade');
            }
            if (!Schema::hasColumn('ratings', 'drug_store_id')) {
                $table->foreignId('drug_store_id')->nullable()->after('order_id')->constrained('users')->onDelete('cascade');
            }
            if (Schema::hasColumn('ratings', 'listing_id')) {
                $table->foreignId('listing_id')->nullable()->change();
            }
            if (Schema::hasColumn('ratings', 'product_id')) {
                $table->foreignId('product_id')->nullable()->change();
            }
        });
    }

    public function down(): void
    {
        Schema::table('ratings', function (Blueprint $table) {
            if (Schema::hasColumn('ratings', 'order_id')) {
                $table->dropForeign(['order_id']);
            }
            if (Schema::hasColumn('ratings', 'drug_store_id')) {
                $table->dropForeign(['drug_store_id']);
            }
            if (Schema::hasColumn('ratings', 'order_id')) {
                $table->dropColumn('order_id');
            }
            if (Schema::hasColumn('ratings', 'drug_store_id')) {
                $table->dropColumn('drug_store_id');
            }
        });
    }
};
