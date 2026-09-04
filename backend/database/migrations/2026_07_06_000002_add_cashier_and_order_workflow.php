<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('orders', 'cashier_id')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->foreignId('cashier_id')->nullable()->after('supplier_id')->constrained('users')->nullOnDelete();
                $table->timestamp('supplier_started_at')->nullable()->after('cashier_id');
                $table->timestamp('supplier_completed_at')->nullable()->after('supplier_started_at');
            });
        }

        if (!Schema::hasTable('order_events')) {
            Schema::create('order_events', function (Blueprint $table) {
                $table->id();
                $table->foreignId('order_id')->nullable()->constrained('orders')->cascadeOnDelete();
                $table->foreignId('task_id')->nullable()->constrained('tasks')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('event_type');
                $table->text('note')->nullable();
                $table->json('meta')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('order_events');

        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'cashier_id')) {
                $table->dropConstrainedForeignId('cashier_id');
            }
            if (Schema::hasColumn('orders', 'supplier_started_at')) {
                $table->dropColumn('supplier_started_at');
            }
            if (Schema::hasColumn('orders', 'supplier_completed_at')) {
                $table->dropColumn('supplier_completed_at');
            }
        });
    }
};
