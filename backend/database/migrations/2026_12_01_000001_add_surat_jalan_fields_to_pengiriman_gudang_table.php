<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pengiriman_gudang', function (Blueprint $table) {
            $table->string('nomor_surat_jalan', 50)->nullable()->unique()->after('sales_order_id');
            $table->foreignId('petugas_id')->nullable()->after('status_pengiriman')
                ->constrained('users')->nullOnDelete();
            $table->string('nama_kurir', 100)->nullable()->after('petugas_id');
            $table->string('no_polisi', 30)->nullable()->after('nama_kurir');
            $table->timestamp('waktu_picking')->nullable()->after('keterangan');
            $table->timestamp('waktu_packing')->nullable()->after('waktu_picking');
            $table->timestamp('waktu_kirim')->nullable()->after('waktu_packing');
            $table->timestamp('waktu_selesai')->nullable()->after('waktu_kirim');
        });
    }

    public function down(): void
    {
        Schema::table('pengiriman_gudang', function (Blueprint $table) {
            $table->dropForeign(['petugas_id']);
            $table->dropUnique(['nomor_surat_jalan']);
            $table->dropColumn([
                'nomor_surat_jalan',
                'petugas_id',
                'nama_kurir',
                'no_polisi',
                'waktu_picking',
                'waktu_packing',
                'waktu_kirim',
                'waktu_selesai',
            ]);
        });
    }
};

