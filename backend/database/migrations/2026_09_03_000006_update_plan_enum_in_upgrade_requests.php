<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Widen the upgrade-request plan enum to include the customer plan slugs
     * (basic / smart / prime) in addition to the legacy store->pharmacy set.
     * SQLite stores the column as plain text, so this is safe / non-destructive.
     */
    public function up(): void
    {
        if (Schema::hasTable('upgrade_requests') && Schema::hasColumn('upgrade_requests', 'plan')) {
            Schema::table('upgrade_requests', function (Blueprint $table) {
                $table->string('plan', 30)->default('basic')->change();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('upgrade_requests') && Schema::hasColumn('upgrade_requests', 'plan')) {
            Schema::table('upgrade_requests', function (Blueprint $table) {
                $table->enum('plan', ['basic', 'pro'])->default('basic')->change();
            });
        }
    }
};
