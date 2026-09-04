<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('drug_master_products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('scientific_name')->nullable();
            $table->string('barcode')->nullable()->index();
            $table->string('strength')->nullable();
            $table->string('dosage_form')->nullable();
            $table->string('manufacturer')->nullable();
            $table->string('category')->nullable();
            $table->string('route')->nullable();
            $table->string('unit')->nullable();
            $table->decimal('reference_price', 10, 2)->nullable();
            $table->json('traits')->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->unsignedBigInteger('created_by_user_id')->nullable();
            $table->timestamps();

            $table->index('name');
            $table->index(['scientific_name', 'strength']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('drug_master_products');
    }
};
