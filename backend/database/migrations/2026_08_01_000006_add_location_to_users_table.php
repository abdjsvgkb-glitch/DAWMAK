<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'location_lat')) {
                $table->decimal('location_lat', 10, 7)->nullable()->after('parent_id');
            }
            if (!Schema::hasColumn('users', 'location_lng')) {
                $table->decimal('location_lng', 10, 7)->nullable()->after('location_lat');
            }
            if (!Schema::hasColumn('users', 'location_updated_at')) {
                $table->datetime('location_updated_at')->nullable()->after('location_lng');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'location_lat')) {
                $table->dropColumn('location_lat');
            }
            if (Schema::hasColumn('users', 'location_lng')) {
                $table->dropColumn('location_lng');
            }
            if (Schema::hasColumn('users', 'location_updated_at')) {
                $table->dropColumn('location_updated_at');
            }
        });
    }
};
