<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (!Schema::hasColumn('products', 'image_path')) {
                $table->string('image_path')->nullable()->after('barcode');
            }
        });

        Schema::table('deliveries', function (Blueprint $table) {
            if (!Schema::hasColumn('deliveries', 'driver_id')) {
                $table->unsignedBigInteger('driver_id')->nullable()->after('driver_name');
            }
            if (!Schema::hasColumn('deliveries', 'location_lat')) {
                $table->decimal('location_lat', 10, 7)->nullable()->after('delivery_notes');
            }
            if (!Schema::hasColumn('deliveries', 'location_lng')) {
                $table->decimal('location_lng', 10, 7)->nullable()->after('location_lat');
            }
            if (!Schema::hasColumn('deliveries', 'location_updated_at')) {
                $table->timestamp('location_updated_at')->nullable()->after('location_lng');
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (Schema::hasColumn('products', 'image_path')) {
                $table->dropColumn('image_path');
            }
        });

        Schema::table('deliveries', function (Blueprint $table) {
            if (Schema::hasColumn('deliveries', 'location_updated_at')) {
                $table->dropColumn('location_updated_at');
            }
            if (Schema::hasColumn('deliveries', 'location_lng')) {
                $table->dropColumn('location_lng');
            }
            if (Schema::hasColumn('deliveries', 'location_lat')) {
                $table->dropColumn('location_lat');
            }
            if (Schema::hasColumn('deliveries', 'driver_id')) {
                $table->dropColumn('driver_id');
            }
        });
    }
};
