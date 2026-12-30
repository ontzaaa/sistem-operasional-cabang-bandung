<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class BarangSeeder extends Seeder
{
    public function run(): void
    {
        $path = database_path('seeders/data/barang.json');
        if (!is_file($path)) {
            throw new RuntimeException("File master barang tidak ditemukan: {$path}");
        }

        $barangs = json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        $now = now();

        $rows = [];
        foreach ($barangs as $b) {
            $kode = trim((string) ($b['kode_barang'] ?? ''));
            $nama = trim((string) ($b['nama_barang'] ?? ''));
            if ($kode === '' || $nama === '') {
                continue;
            }

            $rows[] = [
                'kode_barang' => $kode,
                'kode_induk'  => $b['kode_induk'] ?? null,
                'nama_barang' => $nama,
                'isi_per_box' => max(1, (int) ($b['isi_per_box'] ?? 1)),
                'gudang'      => trim((string) ($b['gudang'] ?? 'BDG')) ?: 'BDG',
                'lokasi_rak'  => $b['lokasi_rak'] ?? null,
                'quantity'    => (int) ($b['quantity'] ?? 0),
                'carton'      => (int) ($b['carton'] ?? 0),
                'pack'        => (int) ($b['pack'] ?? 0),
                'pcs'         => (int) ($b['pcs'] ?? 0),
                'nilai_stock' => round((float) ($b['nilai_stock'] ?? 0), 2),
                'harga'       => round((float) ($b['harga'] ?? 0), 2),
                'harga_trt'   => round((float) ($b['harga_trt'] ?? 0), 2),
                'harga_mtb'   => round((float) ($b['harga_mtb'] ?? 0), 2),
                'harga_msp'   => round((float) ($b['harga_msp'] ?? 0), 2),
                'created_at'  => $now,
                'updated_at'  => $now,
            ];
        }

        DB::transaction(function () use ($rows) {
            foreach (array_chunk($rows, 500) as $chunk) {
                DB::table('barang')->upsert(
                    $chunk,
                    ['kode_barang'],
                    [
                        'kode_induk',
                        'nama_barang',
                        'isi_per_box',
                        'gudang',
                        'lokasi_rak',
                        'quantity',
                        'carton',
                        'pack',
                        'pcs',
                        'nilai_stock',
                        'harga',
                        'harga_trt',
                        'harga_mtb',
                        'harga_msp',
                        'updated_at',
                    ]
                );
            }
        }, 3);
    }
}
