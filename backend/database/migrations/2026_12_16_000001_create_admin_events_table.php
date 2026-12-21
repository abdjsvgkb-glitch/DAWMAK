<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('admin_events', function (Blueprint $table) {
            $table->id();
            $table->string('event_key')->nullable()->unique();
            $table->string('type', 80)->index();
            $table->string('title', 190);
            $table->text('message');
            $table->foreignId('account_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action_url')->nullable();
            $table->json('metadata')->nullable();
            $table->string('email_status', 24)->default('skipped')->index();
            $table->text('email_error')->nullable();
            $table->timestamps();
        });

        Schema::create('admin_event_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('admin_event_id')->constrained('admin_events')->cascadeOnDelete();
            $table->string('recipient');
            $table->string('status', 24)->default('pending')->index();
            $table->text('error')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
            $table->unique(['admin_event_id', 'recipient']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_event_deliveries');
        Schema::dropIfExists('admin_events');
    }
};
