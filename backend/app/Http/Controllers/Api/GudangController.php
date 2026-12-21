<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PengirimanGudang;
use App\Models\SalesOrder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class GudangController extends Controller
{
    /**
     * Transisi status gudang yang diizinkan secara berurutan.
     */
    private const TRANSISI_STATUS = [
        'Menunggu_Picking' => 'Proses_Picking',
        'Proses_Picking'   => 'Proses_Packing',
        'Proses_Packing'   => 'Siap_Kirim',
        'Siap_Kirim'       => 'Diperjalanan',
        'Diperjalanan'     => 'Selesai',
    ];

    /**
     * Status pengiriman yang sudah memiliki Surat Jalan.
     */
    private const STATUS_SURAT_JALAN = [
        'Siap_Kirim',
        'Diperjalanan',
        'Selesai',
    ];

    // =========================================================================
    // SO MASUK — Daftar SO Submitted (hasil import) yang belum masuk antrean gudang
    // =========================================================================
    public function soMasuk(Request $request)
    {
        $validated = $request->validate([
            'search'     => ['nullable', 'string', 'max:100'],
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'end_date'   => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'per_page'   => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = SalesOrder::with([
            'customer:id,kode_pelanggan,nama_pelanggan,kota',
            'user:id,nama_lengkap',
            'detailSalesOrder.barang:id,kode_barang,nama_barang,lokasi_rak',
        ])
            ->where('status', 'Submitted')
            ->whereDoesntHave('pengirimanGudang');

        if (!empty($validated['search'])) {
            $search = $validated['search'];
            $query->where(function ($q) use ($search) {
                $q->where('nomor_so', 'ILIKE', "%{$search}%")
                    ->orWhereHas('customer', fn ($c) =>
                        $c->where('nama_pelanggan', 'ILIKE', "%{$search}%")
                    );
            });
        }

        if (!empty($validated['start_date'])) {
            $query->whereDate('tanggal_so', '>=', $validated['start_date']);
        }

        if (!empty($validated['end_date'])) {
            $query->whereDate('tanggal_so', '<=', $validated['end_date']);
        }

        $orders = $query
            ->orderByDesc('tanggal_so')
            ->orderByDesc('id')
            ->paginate($validated['per_page'] ?? 10);

        return response()->json([
            'status'  => true,
            'message' => 'Daftar Sales Order masuk berhasil diambil.',
            'data'    => $orders,
        ], 200);
    }

    // =========================================================================
    // TERIMA SO — Memasukkan SO (hasil import) ke antrean Menunggu_Picking
    // =========================================================================
    public function terimaSo(int $salesOrderId)
    {
        $pengiriman = DB::transaction(function () use ($salesOrderId) {

            $salesOrder = SalesOrder::whereKey($salesOrderId)
                ->lockForUpdate()
                ->first();

            if (!$salesOrder) {
                abort(404, 'Sales Order tidak ditemukan.');
            }

            if ($salesOrder->status !== 'Submitted') {
                throw ValidationException::withMessages([
                    'status' => "Sales Order berstatus {$salesOrder->status} tidak dapat diterima gudang.",
                ]);
            }

            if ($salesOrder->pengirimanGudang()->exists()) {
                throw ValidationException::withMessages([
                    'sales_order_id' => 'Sales Order ini sudah masuk dalam antrean gudang.',
                ]);
            }

            $pengiriman = $salesOrder->pengirimanGudang()->create([
                'status_pengiriman' => 'Menunggu_Picking',
                'petugas_id'        => Auth::id(),
                'keterangan'        => null,
            ]);

            return $pengiriman->load([
                'salesOrder.customer:id,kode_pelanggan,nama_pelanggan,alamat,kota,no_telepon',
                'salesOrder.detailSalesOrder.barang:id,kode_barang,nama_barang,lokasi_rak',
                'petugas:id,nama_lengkap',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Sales Order berhasil diterima ke antrean gudang.',
            'data'    => $pengiriman,
        ], 201);
    }

    // =========================================================================
    // INDEX — Daftar antrean & pengiriman gudang dengan filter
    // =========================================================================
    public function index(Request $request)
    {
        $validated = $request->validate([
            'status_pengiriman' => [
                'nullable',
                'in:Menunggu_Picking,Proses_Picking,Proses_Packing,Siap_Kirim,Diperjalanan,Selesai',
            ],
            'include_cancelled' => ['nullable', 'boolean'],
            'search'            => ['nullable', 'string', 'max:100'],
            'start_date'        => ['nullable', 'date_format:Y-m-d'],
            'end_date'          => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'per_page'          => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $includeCancelled = filter_var(
            $request->query('include_cancelled', false),
            FILTER_VALIDATE_BOOLEAN
        );

        $query = PengirimanGudang::with([
            'salesOrder:id,nomor_so,tanggal_so,customer_id,user_id,status,grand_total,metode_pembayaran,keterangan',
            'salesOrder.customer:id,kode_pelanggan,nama_pelanggan,kota',
            'salesOrder.user:id,nama_lengkap',
            'salesOrder.detailSalesOrder:id,sales_order_id,barang_id,quantity,satuan,carton,pack',
            'salesOrder.detailSalesOrder.barang:id,kode_barang,nama_barang,lokasi_rak',
            'petugas:id,nama_lengkap',
        ]);

        if (!$includeCancelled) {
            $query->whereHas('salesOrder', fn ($so) =>
                $so->where('status', '!=', 'Cancelled')
            );
        }

        if (!empty($validated['status_pengiriman'])) {
            $query->where('status_pengiriman', $validated['status_pengiriman']);
        }

        if (!empty($validated['search'])) {
            $search = $validated['search'];
            $query->where(function ($q) use ($search) {
                $q->where('nomor_surat_jalan', 'ILIKE', "%{$search}%")
                    ->orWhereHas('salesOrder', function ($so) use ($search) {
                        $so->where('nomor_so', 'ILIKE', "%{$search}%")
                            ->orWhereHas('customer', fn ($c) =>
                                $c->where('nama_pelanggan', 'ILIKE', "%{$search}%")
                            );
                    });
            });
        }

        if (!empty($validated['start_date'])) {
            $query->whereHas('salesOrder', fn ($so) =>
                $so->whereDate('tanggal_so', '>=', $validated['start_date'])
            );
        }

        if (!empty($validated['end_date'])) {
            $query->whereHas('salesOrder', fn ($so) =>
                $so->whereDate('tanggal_so', '<=', $validated['end_date'])
            );
        }

        $pengiriman = $query
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->paginate($validated['per_page'] ?? 10);

        return response()->json([
            'status'  => true,
            'message' => 'Daftar pengiriman gudang berhasil diambil.',
            'data'    => $pengiriman,
        ], 200);
    }

    // =========================================================================
    // PICKING LIST — Detail item, lokasi rak, dan cek ketersediaan stok
    // =========================================================================
    public function pickingList(int $id)
    {
        $pengiriman = PengirimanGudang::with([
            'salesOrder.customer:id,kode_pelanggan,nama_pelanggan,alamat,kota,no_telepon',
            'salesOrder.user:id,nama_lengkap',
            'salesOrder.detailSalesOrder.barang',
            'petugas:id,nama_lengkap',
        ])->find($id);

        if (!$pengiriman || !$pengiriman->salesOrder) {
            return response()->json([
                'status'  => false,
                'message' => 'Data pengiriman gudang tidak ditemukan.',
            ], 404);
        }

        $items = $pengiriman->salesOrder->detailSalesOrder->map(function ($detail) {
            $barang = $detail->barang;
            $qtyDiminta = (float) $detail->quantity;
            $stokTersedia = $barang ? (int) $barang->quantity : 0;

            return [
                'detail_id'     => $detail->id,
                'barang_id'     => $detail->barang_id,
                'kode_barang'   => $barang->kode_barang ?? '-',
                'nama_barang'   => $barang->nama_barang ?? '-',
                'gudang'        => $barang->gudang ?? '-',
                'lokasi_rak'    => $barang->lokasi_rak ?? '-',
                'carton'        => $detail->carton,
                'pack'          => $detail->pack,
                'satuan'        => $detail->satuan,
                'qty_diminta'   => $qtyDiminta,
                'stok_tersedia' => [
                    'quantity' => $stokTersedia,
                    'carton'   => $barang ? (int) $barang->carton : 0,
                    'pack'     => $barang ? (int) $barang->pack : 0,
                    'pcs'      => $barang ? (int) $barang->pcs : 0,
                ],
                'status_stok'   => $stokTersedia >= $qtyDiminta ? 'Cukup' : 'Kurang',
            ];
        });

        return response()->json([
            'status'  => true,
            'message' => 'Picking list berhasil diambil.',
            'data'    => [
                'id'                => $pengiriman->id,
                'status_pengiriman' => $pengiriman->status_pengiriman,
                'nomor_surat_jalan' => $pengiriman->nomor_surat_jalan,
                'petugas'           => $pengiriman->petugas?->nama_lengkap,
                'keterangan'        => $pengiriman->keterangan,
                'sales_order'       => [
                    'id'         => $pengiriman->salesOrder->id,
                    'nomor_so'   => $pengiriman->salesOrder->nomor_so,
                    'tanggal_so' => $pengiriman->salesOrder->tanggal_so?->format('Y-m-d'),
                    'status'     => $pengiriman->salesOrder->status,
                    'salesperson' => $pengiriman->salesOrder->user?->nama_lengkap,
                    'keterangan' => $pengiriman->salesOrder->keterangan,
                    'pelanggan'  => $pengiriman->salesOrder->customer,
                ],
                'items' => $items,
            ],
        ], 200);
    }

    // =========================================================================
    // UPDATE STATUS — Proses tahapan gudang secara berurutan & sinkron SO
    // =========================================================================
    public function updateStatus(Request $request, int $id)
    {
        $validated = $request->validate([
            'status_pengiriman' => [
                'required',
                'in:Proses_Picking,Proses_Packing,Siap_Kirim,Diperjalanan,Selesai',
            ],
            'nama_kurir' => ['nullable', 'string', 'max:100'],
            'no_polisi'  => ['nullable', 'string', 'max:30'],
            'keterangan' => ['nullable', 'string'],
        ]);

        $pengiriman = DB::transaction(function () use ($validated, $id) {

            $pengiriman = PengirimanGudang::whereKey($id)
                ->lockForUpdate()
                ->first();

            if (!$pengiriman) {
                abort(404, 'Data pengiriman gudang tidak ditemukan.');
            }

            $salesOrder = SalesOrder::whereKey($pengiriman->sales_order_id)
                ->lockForUpdate()
                ->first();

            if (!$salesOrder) {
                abort(404, 'Sales Order terkait tidak ditemukan.');
            }

            if ($salesOrder->status === 'Cancelled') {
                throw ValidationException::withMessages([
                    'status' => 'Sales Order sudah dibatalkan sehingga tidak dapat diproses oleh gudang.',
                ]);
            }

            $statusSaatIni = $pengiriman->status_pengiriman;
            $statusTujuan  = $validated['status_pengiriman'];
            $statusBerikutnya = self::TRANSISI_STATUS[$statusSaatIni] ?? null;

            if ($statusTujuan !== $statusBerikutnya) {
                $pesan = $statusBerikutnya
                    ? "Transisi tidak valid. Status saat ini ({$statusSaatIni}) hanya dapat dilanjutkan ke {$statusBerikutnya}."
                    : "Pengiriman sudah berstatus {$statusSaatIni} dan tidak dapat diubah lagi.";

                throw ValidationException::withMessages([
                    'status_pengiriman' => $pesan,
                ]);
            }

            $updateData = [
                'status_pengiriman' => $statusTujuan,
                'petugas_id'        => Auth::id(),
            ];

            if (array_key_exists('keterangan', $validated)) {
                $updateData['keterangan'] = $validated['keterangan'];
            }
            if (!empty($validated['nama_kurir'])) {
                $updateData['nama_kurir'] = $validated['nama_kurir'];
            }
            if (!empty($validated['no_polisi'])) {
                $updateData['no_polisi'] = $validated['no_polisi'];
            }

            // Catat timestamp per tahap & generate Surat Jalan saat Siap_Kirim
            match ($statusTujuan) {
                'Proses_Picking' => $updateData['waktu_picking'] = now(),
                'Proses_Packing' => $updateData['waktu_packing'] = now(),
                'Siap_Kirim'     => $updateData['nomor_surat_jalan'] =
                    $pengiriman->nomor_surat_jalan ?? $this->generateNomorSuratJalan(),
                'Diperjalanan'   => $updateData += [
                    'waktu_kirim'       => now(),
                    'nomor_surat_jalan' => $pengiriman->nomor_surat_jalan ?? $this->generateNomorSuratJalan(),
                ],
                'Selesai'        => $updateData['waktu_selesai'] = now(),
            };

            $pengiriman->update($updateData);

            // Sinkronisasi status Sales Order
            if ($statusTujuan === 'Proses_Picking' && $salesOrder->status === 'Submitted') {
                $salesOrder->update(['status' => 'Diproses']);
            } elseif ($statusTujuan === 'Selesai') {
                $salesOrder->update(['status' => 'Selesai']);
            }

            return $pengiriman->fresh()->load([
                'salesOrder.customer:id,kode_pelanggan,nama_pelanggan,alamat,kota,no_telepon',
                'salesOrder.detailSalesOrder.barang:id,kode_barang,nama_barang,lokasi_rak',
                'petugas:id,nama_lengkap',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => "Status pengiriman berhasil diperbarui ke {$pengiriman->status_pengiriman}.",
            'data'    => $pengiriman,
        ], 200);
    }

    // =========================================================================
    // SURAT JALAN — Data lengkap untuk cetak/preview Surat Jalan
    // =========================================================================
    public function suratJalan(int $id)
    {
        $pengiriman = PengirimanGudang::with([
            'salesOrder.customer',
            'salesOrder.user:id,nama_lengkap',
            'salesOrder.detailSalesOrder.barang:id,kode_barang,nama_barang,lokasi_rak',
            'petugas:id,nama_lengkap',
        ])->find($id);

        if (!$pengiriman || !$pengiriman->salesOrder) {
            return response()->json([
                'status'  => false,
                'message' => 'Data pengiriman gudang tidak ditemukan.',
            ], 404);
        }

        if ($pengiriman->salesOrder->status === 'Cancelled') {
            return response()->json([
                'status'  => false,
                'message' => 'Sales Order sudah dibatalkan.',
            ], 422);
        }

        if (
            !in_array($pengiriman->status_pengiriman, self::STATUS_SURAT_JALAN, true) ||
            empty($pengiriman->nomor_surat_jalan)
        ) {
            return response()->json([
                'status'  => false,
                'message' => 'Surat Jalan hanya tersedia setelah status mencapai Siap_Kirim.',
            ], 422);
        }

        $items = $pengiriman->salesOrder->detailSalesOrder->map(function ($detail) {
            return [
                'kode_barang' => $detail->barang->kode_barang ?? '-',
                'nama_barang' => $detail->barang->nama_barang ?? '-',
                'carton'      => $detail->carton,
                'pack'        => $detail->pack,
                'quantity'    => (float) $detail->quantity,
                'satuan'      => $detail->satuan,
            ];
        });

        return response()->json([
            'status'  => true,
            'message' => 'Data Surat Jalan berhasil diambil.',
            'data'    => [
                'nomor_surat_jalan' => $pengiriman->nomor_surat_jalan,
                'status_pengiriman' => $pengiriman->status_pengiriman,
                'nomor_so'          => $pengiriman->salesOrder->nomor_so,
                'tanggal_so'        => $pengiriman->salesOrder->tanggal_so?->format('Y-m-d'),
                'pelanggan'         => [
                    'kode_pelanggan' => $pengiriman->salesOrder->customer?->kode_pelanggan,
                    'nama_pelanggan' => $pengiriman->salesOrder->customer?->nama_pelanggan,
                    'alamat'         => $pengiriman->salesOrder->customer?->alamat,
                    'kota'           => $pengiriman->salesOrder->customer?->kota,
                    'no_telepon'     => $pengiriman->salesOrder->customer?->no_telepon,
                ],
                'petugas_gudang' => $pengiriman->petugas?->nama_lengkap,
                'nama_kurir'     => $pengiriman->nama_kurir,
                'no_polisi'      => $pengiriman->no_polisi,
                'keterangan'     => $pengiriman->keterangan ?? $pengiriman->salesOrder->keterangan,
                'keterangan_so'  => $pengiriman->salesOrder->keterangan,
                'waktu_picking'  => $pengiriman->waktu_picking?->format('Y-m-d H:i:s'),
                'waktu_packing'  => $pengiriman->waktu_packing?->format('Y-m-d H:i:s'),
                'waktu_kirim'    => $pengiriman->waktu_kirim?->format('Y-m-d H:i:s'),
                'waktu_selesai'  => $pengiriman->waktu_selesai?->format('Y-m-d H:i:s'),
                'items'          => $items,
            ],
        ], 200);
    }

    // =========================================================================
    // PRIVATE — Generate nomor Surat Jalan unik (SJ-YYYYMMDD-0001)
    // =========================================================================
    private function generateNomorSuratJalan(): string
    {
        $tanggalNomor = now()->format('Ymd');
        $prefix       = 'SJ-' . $tanggalNomor . '-';

        DB::select('SELECT pg_advisory_xact_lock(?)', [crc32($prefix)]);

        $nomorTerakhir = PengirimanGudang::where('nomor_surat_jalan', 'like', $prefix . '%')
            ->orderByDesc('nomor_surat_jalan')
            ->value('nomor_surat_jalan');

        $nomorUrut = $nomorTerakhir
            ? ((int) substr($nomorTerakhir, strlen($prefix))) + 1
            : 1;

        return $prefix . str_pad($nomorUrut, 4, '0', STR_PAD_LEFT);
    }
}
