<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('deliveries', function (Blueprint $table) {
            if (!Schema::hasColumn('deliveries', 'accepted_at')) {
                $table->datetime('accepted_at')->nullable()->after('assigned_at');
            }
            if (!Schema::hasColumn('deliveries', 'received_at')) {
                $table->datetime('received_at')->nullable()->after('accepted_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('deliveries', function (Blueprint $table) {
            if (Schema::hasColumn('deliveries', 'accepted_at')) {
                $table->dropColumn('accepted_at');
            }
            if (Schema::hasColumn('deliveries', 'received_at')) {
                $table->dropColumn('received_at');
            }
        });
    }
};