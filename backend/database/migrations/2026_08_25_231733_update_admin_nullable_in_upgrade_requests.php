<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasColumn('upgrade_requests', 'admin_id')) {
            Schema::table('upgrade_requests', function (Blueprint $table) {
                $table->foreignId('admin_id')->nullable()->change();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('upgrade_requests', 'admin_id')) {
            Schema::table('upgrade_requests', function (Blueprint $table) {
                $table->foreignId('admin_id')->nullable(false)->change();
            });
        }
    }
};
