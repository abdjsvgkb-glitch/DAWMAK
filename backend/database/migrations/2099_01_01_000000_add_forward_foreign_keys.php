<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        Schema::table('orders', function (Blueprint $table) {
            $table->foreign('client_id')->references('id')->on('clients')->onDelete('set null');
            $table->foreign('preparer_id')->references('id')->on('preparers')->onDelete('set null');
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->foreign('listing_id')->references('id')->on('marketplace_listings')->onDelete('set null');
        });
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        Schema::table('orders', function (Blueprint $table) {
            $table->dropForeign(['client_id']);
            $table->dropForeign(['preparer_id']);
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->dropForeign(['listing_id']);
        });
    }
};