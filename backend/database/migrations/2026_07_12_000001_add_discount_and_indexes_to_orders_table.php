<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        Schema::table('orders', function (Blueprint $table) {
            if (!Schema::hasColumn('orders', 'discount_percent')) {
                $table->decimal('discount_percent', 8, 2)->default(0)->after('total_amount');
            }

            if (!Schema::hasIndex('orders', 'orders_pharmacy_id_index')) {
                $table->index('pharmacy_id');
            }
            if (!Schema::hasIndex('orders', 'orders_drug_store_id_index')) {
                $table->index('drug_store_id');
            }
            if (!Schema::hasIndex('orders', 'orders_cashier_id_index')) {
                $table->index('cashier_id');
            }
            if (!Schema::hasIndex('orders', 'orders_supplier_id_index')) {
                $table->index('supplier_id');
            }
        });
    }

    public function down()
    {
        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasIndex('orders', 'orders_pharmacy_id_index')) {
                $table->dropIndex('orders_pharmacy_id_index');
            }
            if (Schema::hasIndex('orders', 'orders_drug_store_id_index')) {
                $table->dropIndex('orders_drug_store_id_index');
            }
            if (Schema::hasIndex('orders', 'orders_cashier_id_index')) {
                $table->dropIndex('orders_cashier_id_index');
            }
            if (Schema::hasIndex('orders', 'orders_supplier_id_index')) {
                $table->dropIndex('orders_supplier_id_index');
            }
            if (Schema::hasColumn('orders', 'discount_percent')) {
                $table->dropColumn('discount_percent');
            }
        });
    }
};
