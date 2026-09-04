<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        Schema::table('products', function (Blueprint $table) {
            if (!Schema::hasColumn('products', 'bonus_quantity')) {
                $table->integer('bonus_quantity')->default(0)->after('expiry_date');
            }
            if (!Schema::hasColumn('products', 'bonus_threshold')) {
                $table->integer('bonus_threshold')->default(0)->after('bonus_quantity');
            }
        });
    }

    public function down()
    {
        Schema::table('products', function (Blueprint $table) {
            if (Schema::hasColumn('products', 'bonus_quantity')) {
                $table->dropColumn('bonus_quantity');
            }
            if (Schema::hasColumn('products', 'bonus_threshold')) {
                $table->dropColumn('bonus_threshold');
            }
        });
    }
};
