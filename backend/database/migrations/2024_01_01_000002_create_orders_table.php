<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pharmacy_id')->constrained('users')->onDelete('cascade');
            $table->foreignId('drug_store_id')->nullable()->constrained('users')->onDelete('cascade');
            if (DB::getDriverName() === 'pgsql') {
                $table->foreignId('client_id')->nullable();
                $table->foreignId('preparer_id')->nullable();
            } else {
                $table->foreignId('client_id')->nullable()->constrained('clients')->onDelete('set null');
                $table->foreignId('preparer_id')->nullable()->constrained('preparers')->onDelete('set null');
            }
            $table->foreignId('supplier_id')->nullable()->constrained('users')->onDelete('set null');
            $table->foreignId('cashier_id')->nullable()->constrained('users')->onDelete('set null');
            $table->string('customer_name')->nullable();
            $table->string('customer_phone')->nullable();
            $table->string('customer_location')->nullable();
            $table->decimal('total_amount', 10, 2)->default(0);
            $table->decimal('discount_percent', 5, 2)->default(0);
            $table->enum('status', ['pending', 'accepted', 'preparing', 'completed', 'delivered', 'cancelled', 'returned', 'rejected'])->default('pending');
            $table->string('payment_method')->default('cash');
            $table->decimal('amount_paid', 10, 2)->default(0);
            $table->decimal('due_amount', 10, 2)->default(0);
            $table->decimal('change_due', 10, 2)->default(0);
            $table->string('delivery_method')->default('pickup');
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('orders');
    }
};
