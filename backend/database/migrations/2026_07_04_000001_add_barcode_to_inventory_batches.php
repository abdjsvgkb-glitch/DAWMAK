<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        if (!Schema::hasColumn('inventory_batches', 'barcode')) {
            Schema::table('inventory_batches', function (Blueprint $table) {
                $table->string('barcode')->nullable()->after('batch_number');
            });
        }
    }

    public function down()
    {
        if (Schema::hasColumn('inventory_batches', 'barcode')) {
            Schema::table('inventory_batches', function (Blueprint $table) {
                $table->dropColumn('barcode');
            });
        }
    }
};
