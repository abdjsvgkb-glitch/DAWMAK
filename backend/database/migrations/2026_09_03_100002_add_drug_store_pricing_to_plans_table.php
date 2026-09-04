<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add Drug Store pricing to plans.
     *
     * The existing `monthly_price` / `yearly_price` columns remain the
     * PHARMACY pricing (so existing pharmacy behaviour is unchanged). A plan
     * can additionally carry a separate Drug Store (المذخر) monthly/yearly
     * price. When a plan has no drug-store price set, it falls back to the
     * pharmacy price so nothing breaks for plans not yet configured.
     */
    public function up(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            if (!Schema::hasColumn('plans', 'drug_store_monthly_price')) {
                $table->decimal('drug_store_monthly_price', 10, 2)->nullable()->after('yearly_price');
            }
            if (!Schema::hasColumn('plans', 'drug_store_yearly_price')) {
                $table->decimal('drug_store_yearly_price', 10, 2)->nullable()->after('drug_store_monthly_price');
            }
        });
    }

    public function down(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            if (Schema::hasColumn('plans', 'drug_store_yearly_price')) {
                $table->dropColumn('drug_store_yearly_price');
            }
            if (Schema::hasColumn('plans', 'drug_store_monthly_price')) {
                $table->dropColumn('drug_store_monthly_price');
            }
        });
    }
};
