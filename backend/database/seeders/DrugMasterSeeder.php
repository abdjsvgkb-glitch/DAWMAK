<?php

namespace Database\Seeders;

use App\Models\DrugMasterProduct;
use Illuminate\Database\Seeder;

class DrugMasterSeeder extends Seeder
{
    public function run(): void
    {
        $catalog = [
            ['name' => 'Paracetamol 500mg', 'scientific_name' => 'Paracetamol', 'barcode' => '123456789001', 'strength' => '500mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'GSK', 'category' => 'Analgesic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Amoxicillin 500mg', 'scientific_name' => 'Amoxicillin', 'barcode' => '123456789002', 'strength' => '500mg', 'dosage_form' => 'Capsule', 'manufacturer' => 'GSK', 'category' => 'Antibiotic', 'route' => 'Oral', 'unit' => 'Capsule'],
            ['name' => 'Vitamin C 1000mg', 'scientific_name' => 'Ascorbic Acid', 'barcode' => '123456789003', 'strength' => '1000mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Supplement', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Ibuprofen 400mg', 'scientific_name' => 'Ibuprofen', 'barcode' => '123456789004', 'strength' => '400mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'PFIZER', 'category' => 'Analgesic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Cetirizine 10mg', 'scientific_name' => 'Cetirizine', 'barcode' => '123456789005', 'strength' => '10mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Antihistamine', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Metformin 500mg', 'scientific_name' => 'Metformin', 'barcode' => '123456789006', 'strength' => '500mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Antidiabetic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Omeprazole 20mg', 'scientific_name' => 'Omeprazole', 'barcode' => '123456789007', 'strength' => '20mg', 'dosage_form' => 'Capsule', 'manufacturer' => 'Generic', 'category' => 'PPI', 'route' => 'Oral', 'unit' => 'Capsule'],
            ['name' => 'Azithromycin 250mg', 'scientific_name' => 'Azithromycin', 'barcode' => '123456789008', 'strength' => '250mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'PFIZER', 'category' => 'Macrolide', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Salbutamol Inhaler 100mcg', 'scientific_name' => 'Salbutamol', 'barcode' => '123456789009', 'strength' => '100mcg', 'dosage_form' => 'Inhaler', 'manufacturer' => 'GSK', 'category' => 'Bronchodilator', 'route' => 'Inhalation', 'unit' => 'Inhaler'],
            ['name' => 'Amoxicillin + Clavulanic Acid 625mg', 'scientific_name' => 'Co-amoxiclav', 'barcode' => '123456789010', 'strength' => '625mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'GSK', 'category' => 'Antibiotic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Ciprofloxacin 500mg', 'scientific_name' => 'Ciprofloxacin', 'barcode' => '123456789011', 'strength' => '500mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Antibiotic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Losartan 50mg', 'scientific_name' => 'Losartan', 'barcode' => '123456789012', 'strength' => '50mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'ARB', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Atorvastatin 20mg', 'scientific_name' => 'Atorvastatin', 'barcode' => '123456789013', 'strength' => '20mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Statin', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Levothyroxine 50mcg', 'scientific_name' => 'Levothyroxine', 'barcode' => '123456789014', 'strength' => '50mcg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Thyroid', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Prednisolone 5mg', 'scientific_name' => 'Prednisolone', 'barcode' => '123456789015', 'strength' => '5mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Generic', 'category' => 'Corticosteroid', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Panadol 500mg', 'scientific_name' => 'Paracetamol', 'barcode' => '123456789016', 'strength' => '500mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'GSK', 'category' => 'Analgesic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Augmentin 625mg', 'scientific_name' => 'Co-amoxiclav', 'barcode' => '123456789017', 'strength' => '625mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'GSK', 'category' => 'Antibiotic', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Telfast 120mg', 'scientific_name' => 'Fexofenadine', 'barcode' => '123456789018', 'strength' => '120mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Sanofi', 'category' => 'Antihistamine', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Voltaren 50mg', 'scientific_name' => 'Diclofenac', 'barcode' => '123456789019', 'strength' => '50mg', 'dosage_form' => 'Tablet', 'manufacturer' => 'Novartis', 'category' => 'NSAID', 'route' => 'Oral', 'unit' => 'Tablet'],
            ['name' => 'Neurontin 300mg', 'scientific_name' => 'Gabapentin', 'barcode' => '123456789020', 'strength' => '300mg', 'dosage_form' => 'Capsule', 'manufacturer' => 'Pfizer', 'category' => 'Anticonvulsant', 'route' => 'Oral', 'unit' => 'Capsule'],
        ];

        foreach ($catalog as $item) {
            DrugMasterProduct::updateOrCreate(
                ['name' => $item['name']],
                $item
            );
        }
    }
}
