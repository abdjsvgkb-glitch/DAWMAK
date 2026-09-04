<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        Schema::table('deliveries', function (Blueprint $table) {
            if (!Schema::hasColumn('deliveries', 'pharmacy_name')) {
                $table->string('pharmacy_name')->nullable();
            }
            if (!Schema::hasColumn('deliveries', 'pharmacy_address')) {
                $table->text('pharmacy_address')->nullable();
            }
        });
    }

    public function down()
    {
        Schema::table('deliveries', function (Blueprint $table) {
            if (Schema::hasColumn('deliveries', 'pharmacy_name')) {
                $table->dropColumn('pharmacy_name');
            }
            if (Schema::hasColumn('deliveries', 'pharmacy_address')) {
                $table->dropColumn('pharmacy_address');
            }
        });
    }
};
