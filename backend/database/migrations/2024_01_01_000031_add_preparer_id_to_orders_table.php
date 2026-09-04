<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        if (!Schema::hasColumn('orders', 'preparer_id')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->foreignId('preparer_id')->nullable()->constrained('preparers')->onDelete('set null');
            });
        }
    }

    public function down()
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropForeign(['preparer_id']);
            $table->dropColumn('preparer_id');
        });
    }
};