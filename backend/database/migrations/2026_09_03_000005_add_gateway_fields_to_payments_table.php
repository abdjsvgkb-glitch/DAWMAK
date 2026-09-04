<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            if (!Schema::hasColumn('payments', 'billing')) {
                $table->string('billing', 10)->nullable()->after('plan_id'); // monthly | yearly
            }
            if (!Schema::hasColumn('payments', 'provider')) {
                $table->string('provider', 40)->nullable()->after('method');
            }
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn(['billing', 'provider']);
        });
    }
};
