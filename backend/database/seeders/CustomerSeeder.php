<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class CustomerSeeder extends Seeder
{
    public function run(): void
    {
        $path = database_path('seeders/data/customers.json');
        if (!is_file($path)) {
            throw new RuntimeException("File master customer tidak ditemukan: {$path}");
        }

        $customers = json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        $now = now();

        $rows = [];
        foreach ($customers as $c) {
            $kode = trim((string) ($c['kode_pelanggan'] ?? ''));
            $nama = trim((string) ($c['nama_pelanggan'] ?? ''));
            if ($kode === '' || $nama === '') {
                continue;
            }

            $rows[] = [
                'kode_pelanggan' => $kode,
                'nama_pelanggan' => $nama,
                'alamat'         => $c['alamat'] !== null && trim((string) $c['alamat']) !== ''
                    ? trim((string) $c['alamat'])
                    : null,
                'kota'           => $c['kota'] !== null && trim((string) $c['kota']) !== ''
                    ? trim((string) $c['kota'])
                    : null,
                'created_at'     => $now,
                'updated_at'     => $now,
            ];
        }

        DB::transaction(function () use ($rows) {
            foreach (array_chunk($rows, 500) as $chunk) {
                DB::table('customers')->upsert(
                    $chunk,
                    ['kode_pelanggan'],
                    ['nama_pelanggan', 'alamat', 'kota', 'updated_at']
                );
            }
        }, 3);
    }
}
