<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $indexes = [
            'products' => [
                'products_barcode_index' => ['barcode'],
                'products_name_index' => ['name'],
                'products_scientific_name_index' => ['scientific_name'],
                'products_user_id_index' => ['user_id'],
                'products_user_quantity_index' => ['user_id', 'quantity'],
            ],
            'inventory_batches' => [
                'inventory_batches_barcode_index' => ['barcode'],
                'inventory_batches_product_id_index' => ['product_id'],
                'inventory_batches_expiry_date_index' => ['expiry_date'],
            ],
            'orders' => [
                'orders_pharmacy_id_index' => ['pharmacy_id'],
                'orders_drug_store_id_index' => ['drug_store_id'],
                'orders_supplier_id_index' => ['supplier_id'],
                'orders_cashier_id_index' => ['cashier_id'],
                'orders_client_id_index' => ['client_id'],
                'orders_status_index' => ['status'],
                'orders_created_at_index' => ['created_at'],
                'orders_client_status_index' => ['client_id', 'status'],
            ],
            'order_items' => [
                'order_items_order_id_index' => ['order_id'],
                'order_items_product_id_index' => ['product_id'],
                'order_items_listing_id_index' => ['listing_id'],
            ],
            'marketplace_listings' => [
                'marketplace_listings_makhkhir_id_index' => ['makhkhir_id'],
                'marketplace_listings_product_id_index' => ['product_id'],
                'marketplace_listings_quantity_index' => ['quantity_for_sale'],
            ],
            'clients' => [
                'clients_user_id_index' => ['user_id'],
            ],
            'debts' => [
                'debts_user_id_index' => ['user_id'],
                'debts_client_id_index' => ['client_id'],
                'debts_order_id_index' => ['order_id'],
            ],
            'deliveries' => [
                'deliveries_order_id_index' => ['order_id'],
                'deliveries_driver_id_index' => ['driver_id'],
                'deliveries_status_index' => ['status'],
            ],
            'users' => [
                'users_role_index' => ['role'],
                'users_parent_id_index' => ['parent_id'],
            ],
            'pharmacy_inventories' => [
                'pharmacy_inventories_product_id_index' => ['product_id'],
                'pharmacy_inventories_batch_number_index' => ['batch_number'],
            ],
        ];

        foreach ($indexes as $table => $definitions) {
            if (!Schema::hasTable($table)) {
                continue;
            }

            foreach ($definitions as $name => $columns) {
                if (Schema::hasIndex($table, $name)) {
                    continue;
                }

                $existing = collect(Schema::getIndexes($table));
                $columnKey = implode(',', $columns);
                $alreadyCovered = $existing->contains(function ($index) use ($columns) {
                    return count($index['columns']) >= count($columns)
                        && array_slice(array_values($index['columns']), 0, count($columns)) === array_values($columns);
                });

                if ($alreadyCovered) {
                    continue;
                }

                Schema::table($table, function (Blueprint $t) use ($columns, $name) {
                    $t->index($columns, $name);
                });
            }
        }
    }

    public function down(): void
    {
        $indexes = [
            'products' => [
                'products_barcode_index',
                'products_name_index',
                'products_scientific_name_index',
                'products_user_id_index',
                'products_user_quantity_index',
            ],
            'inventory_batches' => [
                'inventory_batches_barcode_index',
                'inventory_batches_product_id_index',
                'inventory_batches_expiry_date_index',
            ],
            'orders' => [
                'orders_pharmacy_id_index',
                'orders_drug_store_id_index',
                'orders_supplier_id_index',
                'orders_cashier_id_index',
                'orders_client_id_index',
                'orders_status_index',
                'orders_created_at_index',
                'orders_client_status_index',
            ],
            'order_items' => [
                'order_items_order_id_index',
                'order_items_product_id_index',
                'order_items_listing_id_index',
            ],
            'marketplace_listings' => [
                'marketplace_listings_makhkhir_id_index',
                'marketplace_listings_product_id_index',
                'marketplace_listings_quantity_index',
            ],
            'clients' => ['clients_user_id_index'],
            'debts' => ['debts_user_id_index', 'debts_client_id_index', 'debts_order_id_index'],
            'deliveries' => [
                'deliveries_order_id_index',
                'deliveries_driver_id_index',
                'deliveries_status_index',
            ],
            'users' => ['users_role_index', 'users_parent_id_index'],
            'pharmacy_inventories' => [
                'pharmacy_inventories_product_id_index',
                'pharmacy_inventories_batch_number_index',
            ],
        ];

        foreach ($indexes as $table => $names) {
            if (!Schema::hasTable($table)) {
                continue;
            }

            Schema::table($table, function (Blueprint $t) use ($names) {
                foreach ($names as $name) {
                    if (Schema::hasIndex($t->getTable(), $name)) {
                        $t->dropIndex($name);
                    }
                }
            });
        }
    }
};
