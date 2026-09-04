<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add an explicit, persisted business/account type to users.
     *
     * The account type is the source of truth for a customer's business type
     * (pharmacy صيدلية / drug_store المذخر). Previously the account type was
     * only the `role` column, which was corrupted by an earlier migration that
     * force-set unrecognised roles to 'pharmacy'. Keeping `account_type`
     * separate means a drug store can never silently become a pharmacy.
     *
     * For existing rows we backfill account_type from the (normalised) role as
     * a one-time data migration.
     */
    public function up(): void
    {
        if (!Schema::hasColumn('users', 'account_type')) {
            Schema::table('users', function (Blueprint $table) {
                $table->string('account_type', 30)->nullable()->after('role');
            });
        }

        // One-time backfill from the legacy role column. Only customer-facing
        // business types are mapped; admins/support/other roles stay null.
        $driver = DB::getDriverName();
        if ($driver === 'mysql') {
            DB::statement("UPDATE users SET account_type = role WHERE role IN ('pharmacy','drug_store','store') AND (account_type IS NULL OR account_type = '')");
        } else {
            DB::table('users')
                ->whereIn('role', ['pharmacy', 'drug_store', 'store'])
                ->where(function ($q) {
                    $q->whereNull('account_type')->orWhere('account_type', '');
                })
                ->update(['account_type' => DB::raw('role')]);
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('users', 'account_type')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('account_type');
            });
        }
    }
};
