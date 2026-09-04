<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        if (!Schema::hasColumn('order_items', 'is_bonus')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->boolean('is_bonus')->default(false)->after('price');
            });
        }
    }

    public function down()
    {
        if (Schema::hasColumn('order_items', 'is_bonus')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->dropColumn('is_bonus');
            });
        }
    }
};
