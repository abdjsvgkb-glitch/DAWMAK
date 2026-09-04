<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Extend the existing plans table with admin-friendly fields:
     * slug, monthly/yearly pricing, per-plan limits and soft deactivation.
     * All new columns are nullable/defaulted so legacy rows remain valid.
     */
    public function up(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            if (!Schema::hasColumn('plans', 'slug')) {
                $table->string('slug', 80)->nullable()->after('name');
            }
            if (!Schema::hasColumn('plans', 'monthly_price')) {
                $table->decimal('monthly_price', 10, 2)->nullable()->after('price');
            }
            if (!Schema::hasColumn('plans', 'yearly_price')) {
                $table->decimal('yearly_price', 10, 2)->nullable()->after('monthly_price');
            }
            if (!Schema::hasColumn('plans', 'max_users')) {
                $table->unsignedInteger('max_users')->nullable()->after('max_products');
            }
            if (!Schema::hasColumn('plans', 'max_branches')) {
                $table->unsignedInteger('max_branches')->nullable()->after('max_users');
            }
            if (!Schema::hasColumn('plans', 'max_warehouses')) {
                $table->unsignedInteger('max_warehouses')->nullable()->after('max_branches');
            }
            if (!Schema::hasColumn('plans', 'limits')) {
                $table->json('limits')->nullable()->after('features');
            }
            if (!Schema::hasColumn('plans', 'deactivated_at')) {
                $table->timestamp('deactivated_at')->nullable()->after('is_active');
            }
        });
    }

    public function down(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            foreach (['slug', 'monthly_price', 'yearly_price', 'max_users', 'max_branches', 'max_warehouses', 'limits', 'deactivated_at'] as $col) {
                if (Schema::hasColumn('plans', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
