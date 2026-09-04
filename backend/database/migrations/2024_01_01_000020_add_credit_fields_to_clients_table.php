<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            if (!Schema::hasColumn('clients', 'credit_limit')) {
                $table->decimal('credit_limit', 10, 2)->default(10000);
            }
            if (!Schema::hasColumn('clients', 'current_debt')) {
                $table->decimal('current_debt', 10, 2)->default(0);
            }
            if (!Schema::hasColumn('clients', 'tier')) {
                $table->enum('tier', ['Normal', 'Silver', 'Gold', 'VIP'])->default('Normal');
            }
        });
    }

    public function down(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            if (Schema::hasColumn('clients', 'credit_limit')) {
                $table->dropColumn('credit_limit');
            }
            if (Schema::hasColumn('clients', 'current_debt')) {
                $table->dropColumn('current_debt');
            }
            if (Schema::hasColumn('clients', 'tier')) {
                $table->dropColumn('tier');
            }
        });
    }
};
