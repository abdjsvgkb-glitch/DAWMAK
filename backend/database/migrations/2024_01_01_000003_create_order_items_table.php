<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up()
    {
        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->onDelete('cascade');
            $table->foreignId('product_id')->constrained()->onDelete('cascade');
            if (DB::getDriverName() === 'pgsql') {
                $table->foreignId('listing_id')->nullable();
            } else {
                $table->foreignId('listing_id')->nullable()->constrained('marketplace_listings')->onDelete('set null');
            }
            $table->integer('quantity');
            $table->decimal('price', 10, 2);
            $table->boolean('is_bonus')->default(false);
            $table->boolean('is_prepared')->default(false);
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('order_items');
    }
};
