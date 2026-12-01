<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PengirimanGudang extends Model
{
    protected $table = 'pengiriman_gudang';

    protected $fillable = [
        'sales_order_id',
        'nomor_surat_jalan',
        'status_pengiriman',
        'petugas_id',
        'nama_kurir',
        'no_polisi',
        'keterangan',
        'waktu_picking',
        'waktu_packing',
        'waktu_kirim',
        'waktu_selesai',
    ];

    protected $casts = [
        'waktu_picking' => 'datetime',
        'waktu_packing' => 'datetime',
        'waktu_kirim'   => 'datetime',
        'waktu_selesai' => 'datetime',
    ];

    public function salesOrder(): BelongsTo
    {
        return $this->belongsTo(SalesOrder::class);
    }

    public function petugas(): BelongsTo
    {
        return $this->belongsTo(User::class, 'petugas_id');
    }
}
