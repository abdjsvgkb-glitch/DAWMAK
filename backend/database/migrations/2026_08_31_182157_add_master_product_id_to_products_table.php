<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (!Schema::hasColumn('products', 'master_product_id')) {
                $table->foreignId('master_product_id')
                    ->nullable()
                    ->after('user_id')
                    ->constrained('drug_master_products')
                    ->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (Schema::hasColumn('products', 'master_product_id')) {
                $table->dropConstrainedForeignId('master_product_id');
            }
        });
    }
};
