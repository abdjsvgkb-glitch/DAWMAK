<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('smart_scans', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->string('scan_type', 30);
            $table->string('status', 20)->default('processed');
            $table->string('image_path')->nullable();
            $table->json('extracted_data')->nullable();
            $table->decimal('confidence', 5, 2)->default(0);
            $table->text('error')->nullable();
            $table->timestamps();

            $table->index('user_id');
            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('smart_scans');
    }
};