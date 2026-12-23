<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Akun Divisi Admin
        User::updateOrCreate(
            ['username' => 'admin'],
            [
                'nama_lengkap'    => 'Admin Cabang',
                'email'           => 'admin@solomurni.co.id',
                'password'        => Hash::make('password123'),
                'divisi'          => 'admin',
                'no_telepon'      => '0812-2000-0001',
                'domisili'        => 'Bandung, Jawa Barat',
                'jabatan'         => 'Administrator Operasional',
                'cabang'          => 'PT Solo Murni Cabang Bandung',
                'atasan_langsung' => 'Kepala Cabang Bandung',
            ]
        );

        // 2. Akun Divisi Penjualan
        User::updateOrCreate(
            ['username' => 'sales1'],
            [
                'nama_lengkap'    => 'Sales Bandung',
                'email'           => 'sales@solomurni.co.id',
                'password'        => Hash::make('password123'),
                'divisi'          => 'penjualan',
                'no_telepon'      => '0812-2000-0002',
                'domisili'        => 'Bandung, Jawa Barat',
                'jabatan'         => 'Staf Penjualan',
                'cabang'          => 'PT Solo Murni Cabang Bandung',
                'atasan_langsung' => 'Koordinator Penjualan Bandung',
            ]
        );

        // 3. Akun Divisi Gudang
        User::updateOrCreate(
            ['username' => 'gudang1'],
            [
                'nama_lengkap'    => 'Staf Gudang',
                'email'           => 'gudang@solomurni.co.id',
                'password'        => Hash::make('password123'),
                'divisi'          => 'gudang',
                'no_telepon'      => '0812-2000-0003',
                'domisili'        => 'Gedebage, Bandung',
                'jabatan'         => 'Staf Operasional Gudang',
                'cabang'          => 'Gudang De Prima Tera Bandung',
                'atasan_langsung' => 'Kepala Gudang Cabang Bandung',
            ]
        );
    }
}