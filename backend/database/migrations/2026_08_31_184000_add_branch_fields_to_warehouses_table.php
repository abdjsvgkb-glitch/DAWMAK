<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('warehouses', function (Blueprint $table) {
            if (!Schema::hasColumn('warehouses', 'branch_type')) {
                $table->string('branch_type')->default('branch'); // main | branch | kiosk
            }
            if (!Schema::hasColumn('warehouses', 'phone')) {
                $table->string('phone')->nullable();
            }
            if (!Schema::hasColumn('warehouses', 'address')) {
                $table->text('address')->nullable();
            }
            if (!Schema::hasColumn('warehouses', 'manager_name')) {
                $table->string('manager_name')->nullable();
            }
            if (!Schema::hasColumn('warehouses', 'is_main')) {
                $table->boolean('is_main')->default(false);
            }
        });
    }

    public function down(): void
    {
        Schema::table('warehouses', function (Blueprint $table) {
            $columns = ['branch_type', 'phone', 'address', 'manager_name', 'is_main'];
            foreach ($columns as $column) {
                if (Schema::hasColumn('warehouses', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
