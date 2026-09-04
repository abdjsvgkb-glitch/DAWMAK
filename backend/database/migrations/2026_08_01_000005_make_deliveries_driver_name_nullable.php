<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('deliveries', 'driver_name')) {
            Schema::table('deliveries', function (Blueprint $table) {
                $table->string('driver_name')->nullable()->change();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('deliveries', 'driver_name')) {
            Schema::table('deliveries', function (Blueprint $table) {
                $table->string('driver_name')->change();
            });
        }
    }
};
