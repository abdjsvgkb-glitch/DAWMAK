<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('smart_scan_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('smart_scan_id');
            $table->string('name', 255);
            $table->string('scientific_name', 255)->nullable();
            $table->string('barcode', 100)->nullable();
            $table->string('strength', 100)->nullable();
            $table->string('dosage_form', 100)->nullable();
            $table->string('manufacturer', 255)->nullable();
            $table->string('category', 100)->nullable();
            $table->integer('quantity')->default(1);
            $table->decimal('price', 12, 2)->default(0);
            $table->string('batch_number', 100)->nullable();
            $table->date('expiry_date')->nullable();
            $table->decimal('confidence', 5, 2)->default(0);
            $table->boolean('is_uncertain')->default(false);
            $table->json('possible_values')->nullable();
            $table->string('source', 20)->nullable();
            $table->unsignedBigInteger('matched_master_id')->nullable();
            $table->unsignedBigInteger('matched_product_id')->nullable();
            $table->string('match_source', 20)->nullable();
            $table->boolean('is_confirmed')->default(false);
            $table->text('note')->nullable();
            $table->timestamps();

            $table->index('smart_scan_id');
            $table->foreign('smart_scan_id')->references('id')->on('smart_scans')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('smart_scan_items');
    }
};