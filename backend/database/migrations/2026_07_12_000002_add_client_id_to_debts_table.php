<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        if (!Schema::hasColumn('debts', 'client_id')) {
            Schema::table('debts', function (Blueprint $table) {
                $table->foreignId('client_id')->nullable()->after('order_id')->constrained()->onDelete('cascade');
            });
        }
    }

    public function down()
    {
        if (Schema::hasColumn('debts', 'client_id')) {
            Schema::table('debts', function (Blueprint $table) {
                $table->dropForeign(['client_id']);
                $table->dropColumn('client_id');
            });
        }
    }
};
