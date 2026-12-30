<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Barang;
use App\Models\SalesOrder;
use App\Services\SuratJalanNumberService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SalesOrderController extends Controller
{
    // =========================================================================
    // 1 & 3 — INDEX: Daftar SO dengan filter pencarian, status, dan tanggal
    //          Hak akses: divisi:penjualan,admin (diterapkan di route)
    // =========================================================================
    public function index(Request $request)
    {
        $validated = $request->validate([
            // 3. Filter pencarian
            'search'     => ['nullable', 'string', 'max:100'],
            // 3. Filter status
            'status'     => ['nullable', 'in:Submitted,Diproses,Selesai,Cancelled'],
            // 3. Filter tanggal
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'end_date'   => [
                'nullable',
                'date_format:Y-m-d',
                'after_or_equal:start_date',
            ],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $perPage = (int) ($validated['per_page'] ?? 10);
        $page    = max(1, (int) $request->query('page', 1));
        $offset  = ($page - 1) * $perPage;

        $baseQuery = DB::table('sales_orders as so')
            ->leftJoin('customers as c', 'c.id', '=', 'so.customer_id')
            ->leftJoin('users as u', 'u.id', '=', 'so.user_id')
            ->leftJoin('pengiriman_gudang as pg', 'pg.sales_order_id', '=', 'so.id')
            ->leftJoin('users as pu', 'pu.id', '=', 'pg.petugas_id');

        // 3. Pencarian: nomor SO atau nama pelanggan
        if (!empty($validated['search'])) {
            $searchLike = '%' . mb_strtolower($validated['search']) . '%';
            $baseQuery->where(function ($q) use ($searchLike) {
                $q->whereRaw('LOWER(so.nomor_so) LIKE ?', [$searchLike])
                    ->orWhereRaw('LOWER(c.nama_pelanggan) LIKE ?', [$searchLike]);
            });
        }

        // 3. Filter status
        if (!empty($validated['status'])) {
            $baseQuery->where('so.status', $validated['status']);
        }

        // 3. Filter rentang tanggal
        if (!empty($validated['start_date'])) {
            $baseQuery->whereDate('so.tanggal_so', '>=', $validated['start_date']);
        }
        if (!empty($validated['end_date'])) {
            $baseQuery->whereDate('so.tanggal_so', '<=', $validated['end_date']);
        }

        // Query 1: Ambil header SO + relasi + total count dalam satu round-trip DB
        $rows = (clone $baseQuery)
            ->select([
                'so.id',
                'so.nomor_so',
                'so.no_po',
                'so.tanggal_so',
                'so.customer_id',
                'so.user_id',
                'so.metode_pembayaran',
                'so.keterangan',
                'so.status',
                'so.status_pembayaran',
                'so.subtotal',
                'so.grand_total',
                'so.created_at',
                'so.updated_at',
                'c.id as c_id',
                'c.kode_pelanggan as c_kode_pelanggan',
                'c.nama_pelanggan as c_nama_pelanggan',
                'c.kota as c_kota',
                'u.id as u_id',
                'u.nama_lengkap as u_nama_lengkap',
                'pg.id as pg_id',
                'pg.sales_order_id as pg_sales_order_id',
                'pg.nomor_surat_jalan as pg_nomor_surat_jalan',
                'pg.status_pengiriman as pg_status_pengiriman',
                'pg.petugas_id as pg_petugas_id',
                'pg.waktu_picking as pg_waktu_picking',
                'pg.waktu_packing as pg_waktu_packing',
                'pg.nama_kurir as pg_nama_kurir',
                'pg.no_polisi as pg_no_polisi',
                'pg.keterangan as pg_keterangan',
                'pu.id as pu_id',
                'pu.nama_lengkap as pu_nama_lengkap',
                DB::raw('COUNT(*) OVER() as _total_count'),
            ])
            ->orderByDesc('so.tanggal_so')
            ->orderByDesc('so.id')
            ->limit($perPage)
            ->offset($offset)
            ->get();

        if ($rows->isNotEmpty()) {
            $total = (int) $rows->first()->_total_count;
        } elseif ($page > 1) {
            $total = (int) (clone $baseQuery)->count();
        } else {
            $total = 0;
        }

        // Query 2: Ambil detail SO + barang sekaligus dalam satu round-trip DB
        $detailsByOrder = [];
        if ($rows->isNotEmpty()) {
            $orderIds = $rows->pluck('id')->all();
            $detailRows = DB::table('detail_sales_orders as d')
                ->leftJoin('barang as b', 'b.id', '=', 'd.barang_id')
                ->whereIn('d.sales_order_id', $orderIds)
                ->select([
                    'd.id',
                    'd.sales_order_id',
                    'd.barang_id',
                    'd.quantity',
                    'd.satuan',
                    'd.carton',
                    'd.pack',
                    'd.harga',
                    'd.subtotal',
                    'd.pack_per_carton_snapshot',
                    'd.isi_per_pack_snapshot',
                    'd.created_at',
                    'd.updated_at',
                    'b.id as b_id',
                    'b.kode_barang as b_kode_barang',
                    'b.nama_barang as b_nama_barang',
                    'b.lokasi_rak as b_lokasi_rak',
                ])
                ->orderBy('d.id')
                ->get();

            foreach ($detailRows as $d) {
                $detailsByOrder[$d->sales_order_id][] = [
                    'id'                       => $d->id,
                    'sales_order_id'           => $d->sales_order_id,
                    'barang_id'                => $d->barang_id,
                    'quantity'                 => $d->quantity !== null ? (float) $d->quantity : null,
                    'satuan'                   => $d->satuan,
                    'carton'                   => $d->carton !== null ? (float) $d->carton : null,
                    'pack'                     => $d->pack !== null ? (float) $d->pack : null,
                    'harga'                    => $d->harga !== null ? (float) $d->harga : null,
                    'subtotal'                 => $d->subtotal !== null ? (float) $d->subtotal : null,
                    'pack_per_carton_snapshot' => $d->pack_per_carton_snapshot !== null ? (int) $d->pack_per_carton_snapshot : null,
                    'isi_per_pack_snapshot'    => $d->isi_per_pack_snapshot !== null ? (int) $d->isi_per_pack_snapshot : null,
                    'created_at'               => $d->created_at,
                    'updated_at'               => $d->updated_at,
                    'barang'                   => $d->b_id !== null ? [
                        'id'          => $d->b_id,
                        'kode_barang' => $d->b_kode_barang,
                        'nama_barang' => $d->b_nama_barang,
                        'lokasi_rak'  => $d->b_lokasi_rak,
                    ] : null,
                ];
            }
        }

        $items = $rows->map(fn ($row) => [
            'id'                 => $row->id,
            'nomor_so'           => $row->nomor_so,
            'no_po'              => $row->no_po,
            'tanggal_so'         => $row->tanggal_so,
            'customer_id'        => $row->customer_id,
            'user_id'            => $row->user_id,
            'metode_pembayaran'  => $row->metode_pembayaran,
            'keterangan'         => $row->keterangan,
            'status'             => $row->status,
            'status_pembayaran'  => $row->status_pembayaran ?? 'Belum_Lunas',
            'subtotal'           => $row->subtotal !== null ? (float) $row->subtotal : 0.0,
            'grand_total'        => $row->grand_total !== null ? (float) $row->grand_total : 0.0,
            'created_at'         => $row->created_at,
            'updated_at'         => $row->updated_at,
            'customer'           => $row->c_id !== null ? [
                'id'             => $row->c_id,
                'kode_pelanggan' => $row->c_kode_pelanggan,
                'nama_pelanggan' => $row->c_nama_pelanggan,
                'kota'           => $row->c_kota,
            ] : null,
            'user'               => $row->u_id !== null ? [
                'id'           => $row->u_id,
                'nama_lengkap' => $row->u_nama_lengkap,
            ] : null,
            'detail_sales_order' => $detailsByOrder[$row->id] ?? [],
            'pengiriman_gudang'  => $row->pg_id !== null ? [
                'id'                => $row->pg_id,
                'sales_order_id'    => $row->pg_sales_order_id,
                'nomor_surat_jalan' => $row->pg_nomor_surat_jalan,
                'status_pengiriman' => $row->pg_status_pengiriman,
                'petugas_id'        => $row->pg_petugas_id,
                'waktu_picking'     => $row->pg_waktu_picking,
                'waktu_packing'     => $row->pg_waktu_packing,
                'nama_kurir'        => $row->pg_nama_kurir,
                'no_polisi'         => $row->pg_no_polisi,
                'keterangan'        => $row->pg_keterangan,
                'petugas'           => $row->pu_id !== null ? [
                    'id'           => $row->pu_id,
                    'nama_lengkap' => $row->pu_nama_lengkap,
                ] : null,
            ] : null,
        ]);

        $salesOrders = new LengthAwarePaginator(
            $items,
            $total,
            $perPage,
            $page,
            [
                'path'  => $request->url(),
                'query' => $request->query(),
            ]
        );

        return response()->json([
            'status'  => true,
            'message' => 'Daftar Sales Order berhasil diambil.',
            'data'    => $salesOrders,
        ], 200);
    }

    // =========================================================================
    // SHOW — Detail satu Sales Order
    // =========================================================================
    public function show(int $id)
    {
        $salesOrder = SalesOrder::with([
            'customer',
            'user',
            'detailSalesOrder.barang',
            'pengirimanGudang',
        ])->find($id);

        if (!$salesOrder) {
            return response()->json([
                'status'  => false,
                'message' => 'Sales Order tidak ditemukan.',
            ], 404);
        }

        return response()->json([
            'status'  => true,
            'message' => 'Detail Sales Order berhasil diambil.',
            'data'    => $salesOrder,
        ], 200);
    }

    // =========================================================================
    // NEXT SURAT JALAN — Ambil saran No. Surat Jalan lanjutan dari data terakhir
    // =========================================================================
    public function nextSuratJalan(SuratJalanNumberService $sjService)
    {
        $lastRecorded = $sjService->getLatestRecorded();
        $nextNumber   = $sjService->incrementNumber($lastRecorded, $sjService->collectUsedNumbers());

        return response()->json([
            'status' => true,
            'data'   => [
                'last_no_surat_jalan' => $lastRecorded,
                'next_no_surat_jalan' => $nextNumber,
            ],
        ], 200);
    }

    // =========================================================================
    // STORE — Buat SO baru (No. Invoice diisi manual oleh bagian Penjualan)
    // 1. Validasi carton & pack   2. Validasi harga & subtotal
    // 5. Hak akses via route middleware divisi:penjualan,admin
    // =========================================================================
    public function store(Request $request)
    {
        if ($request->has('nomor_so')) {
            $request->merge([
                'nomor_so' => trim((string) $request->input('nomor_so')),
            ]);
        }

        $validated = $request->validate($this->detailRules(), $this->validationMessages());

        // 5. Validasi duplikasi barang dalam satu SO
        $this->validasiDuplikasiBarang($validated['details']);

        $salesOrder = DB::transaction(function () use ($validated) {

            $salesOrder = SalesOrder::create([
                'nomor_so'          => $validated['nomor_so'],
                'no_po'             => $validated['no_po'] ?? null,
                'tanggal_so'        => $validated['tanggal_so'],
                'customer_id'       => $validated['customer_id'],
                'user_id'           => Auth::id(),
                'metode_pembayaran' => $validated['metode_pembayaran'] ?? null,
                'keterangan'        => $validated['keterangan'] ?? null,
                'status'            => 'Submitted',
                'subtotal'          => 0,
                'grand_total'       => 0,
            ]);

            // 1 & 2: Validasi dan simpan detail (carton, pack, harga, subtotal)
            $totalSO = $this->simpanDetails($salesOrder, $validated['details']);

            $salesOrder->update([
                'subtotal'    => $totalSO,
                'grand_total' => $totalSO,
            ]);

            // Buat catatan awal antrian gudang
            $salesOrder->pengirimanGudang()->create([
                'status_pengiriman' => 'Menunggu_Picking',
                'keterangan'        => null,
            ]);

            return $salesOrder->load([
                'customer',
                'user',
                'detailSalesOrder.barang',
                'pengirimanGudang',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Sales Order berhasil dibuat.',
            'data'    => $salesOrder,
        ], 201);
    }

    // =========================================================================
    // UPDATE — Edit SO
    // 4. Pembatasan edit: hanya jika status Submitted & gudang Menunggu_Picking
    // 1 & 2. Validasi carton, pack, harga, subtotal tetap berjalan
    // =========================================================================
    public function update(Request $request, int $id)
    {
        if ($request->has('nomor_so')) {
            $request->merge([
                'nomor_so' => trim((string) $request->input('nomor_so')),
            ]);
        }

        $validated = $request->validate($this->detailRules($id), $this->validationMessages());

        // 5. Validasi duplikasi barang dalam satu SO
        $this->validasiDuplikasiBarang($validated['details']);

        $salesOrder = DB::transaction(function () use ($validated, $id) {

            $salesOrder = SalesOrder::whereKey($id)->lockForUpdate()->first();

            if (!$salesOrder) {
                throw new HttpResponseException(response()->json([
                    'status'  => false,
                    'message' => 'Sales Order tidak ditemukan.',
                ], 404));
            }

            $salesOrder->load(['detailSalesOrder', 'pengirimanGudang']);

            // 4. Pembatasan edit: SO hanya bisa diedit jika belum diproses gudang
            $this->pastikanBisaDiedit($salesOrder);

            // Simpan harga lama per barang_id sebelum detail dihapus
            $hargaLama = $salesOrder->detailSalesOrder
                ->pluck('harga', 'barang_id')
                ->all();

            $salesOrder->update([
                'nomor_so'          => $validated['nomor_so'],
                'no_po'             => $validated['no_po'] ?? null,
                'tanggal_so'        => $validated['tanggal_so'],
                'customer_id'       => $validated['customer_id'],
                'metode_pembayaran' => $validated['metode_pembayaran'] ?? null,
                'keterangan'        => $validated['keterangan'] ?? null,
            ]);

            $salesOrder->detailSalesOrder()->delete();

            // 1 & 2: Validasi dan simpan detail baru
            $totalSO = $this->simpanDetails(
                $salesOrder,
                $validated['details'],
                $hargaLama
            );

            $salesOrder->update([
                'subtotal'    => $totalSO,
                'grand_total' => $totalSO,
            ]);

            return $salesOrder->fresh()->load([
                'customer',
                'user',
                'detailSalesOrder.barang',
                'pengirimanGudang',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Sales Order berhasil diperbarui.',
            'data'    => $salesOrder,
        ], 200);
    }

    // =========================================================================
    // CANCEL — Batalkan SO
    // 4. Hanya bisa dibatalkan jika belum diproses gudang (sama dengan aturan edit)
    // 5. Hak akses: divisi:penjualan,admin via route
    // =========================================================================
    public function cancel(int $id)
    {
        $salesOrder = DB::transaction(function () use ($id) {

            $salesOrder = SalesOrder::whereKey($id)->lockForUpdate()->first();

            if (!$salesOrder) {
                throw new HttpResponseException(response()->json([
                    'status'  => false,
                    'message' => 'Sales Order tidak ditemukan.',
                ], 404));
            }

            $salesOrder->load('pengirimanGudang');

            // 4. Pembatasan: SO yang sudah diproses gudang tidak bisa dibatalkan
            $this->pastikanBisaDiedit($salesOrder);

            if ($salesOrder->status === 'Cancelled') {
                throw ValidationException::withMessages([
                    'status' => 'Sales Order ini sudah dibatalkan sebelumnya.',
                ]);
            }

            $salesOrder->update(['status' => 'Cancelled']);

            if ($salesOrder->pengirimanGudang && empty($salesOrder->pengirimanGudang->keterangan)) {
                $salesOrder->pengirimanGudang->update([
                    'keterangan' => 'Dibatalkan oleh Penjualan',
                ]);
            }

            return $salesOrder->fresh()->load([
                'customer',
                'user',
                'detailSalesOrder.barang',
                'pengirimanGudang',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Sales Order berhasil dibatalkan.',
            'data'    => $salesOrder,
        ], 200);
    }

    // =========================================================================
    // UPDATE STATUS — Ubah status Sales Order langsung dari Penjualan & sinkron Gudang
    // =========================================================================
    public function updateStatus(Request $request, int $id)
    {
        $validated = $request->validate([
            'status' => [
                'required',
                'string',
                'in:Pending,Selesai,Terkirim,Terkirim (Lunas),Terkirim (Belum Lunas),Submitted,Diproses',
            ],
        ]);

        $salesOrder = DB::transaction(function () use ($validated, $id) {
            $salesOrder = SalesOrder::whereKey($id)->lockForUpdate()->first();

            if (!$salesOrder) {
                throw new HttpResponseException(response()->json([
                    'status'  => false,
                    'message' => 'Sales Order tidak ditemukan.',
                ], 404));
            }

            if ($salesOrder->status === 'Cancelled') {
                throw ValidationException::withMessages([
                    'status' => 'Sales Order yang sudah dibatalkan tidak dapat diubah statusnya.',
                ]);
            }

            $salesOrder->load('pengirimanGudang');
            $target = $validated['status'];

            if (in_array($target, ['Pending', 'Submitted'], true)) {
                $salesOrder->update(['status' => 'Submitted']);
                if ($salesOrder->pengirimanGudang) {
                    $salesOrder->pengirimanGudang->update([
                        'status_pengiriman' => 'Menunggu_Picking',
                    ]);
                }
            } elseif ($target === 'Selesai') {
                $salesOrder->update(['status' => 'Selesai']);
                $pg = $salesOrder->pengirimanGudang;
                if ($pg) {
                    $pg->update([
                        'status_pengiriman' => 'Selesai',
                        'waktu_selesai'     => $pg->waktu_selesai ?? now(),
                    ]);
                } else {
                    $salesOrder->pengirimanGudang()->create([
                        'status_pengiriman' => 'Selesai',
                        'waktu_selesai'     => now(),
                    ]);
                }
            } else {
                $updateOrder = ['status' => 'Diproses'];
                if ($target === 'Terkirim (Lunas)') {
                    $updateOrder['status_pembayaran'] = 'Lunas';
                } elseif ($target === 'Terkirim (Belum Lunas)') {
                    $updateOrder['status_pembayaran'] = 'Belum_Lunas';
                }
                $salesOrder->update($updateOrder);
                $pg = $salesOrder->pengirimanGudang;
                if ($pg) {
                    $pg->update([
                        'status_pengiriman' => 'Diperjalanan',
                        'waktu_kirim'       => $pg->waktu_kirim ?? now(),
                    ]);
                } else {
                    $salesOrder->pengirimanGudang()->create([
                        'status_pengiriman' => 'Diperjalanan',
                        'waktu_kirim'       => now(),
                    ]);
                }
            }

            return $salesOrder->fresh()->load([
                'customer',
                'user',
                'detailSalesOrder.barang',
                'pengirimanGudang',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Status Sales Order berhasil diperbarui.',
            'data'    => $salesOrder,
        ], 200);
    }

    // =========================================================================
    // UPDATE PAYMENT STATUS — Ubah status pembayaran (Lunas / Belum_Lunas)
    // =========================================================================
    public function updatePaymentStatus(Request $request, int $id)
    {
        $validated = $request->validate([
            'status_pembayaran' => ['required', 'string', 'in:Lunas,Belum_Lunas'],
        ]);

        $salesOrder = SalesOrder::find($id);

        if (!$salesOrder) {
            return response()->json([
                'status'  => false,
                'message' => 'Sales Order tidak ditemukan.',
            ], 404);
        }

        if ($salesOrder->status === 'Cancelled') {
            throw ValidationException::withMessages([
                'status_pembayaran' => 'Sales Order yang sudah dibatalkan tidak dapat diubah status pembayarannya.',
            ]);
        }

        $salesOrder->update([
            'status_pembayaran' => $validated['status_pembayaran'],
        ]);

        $salesOrder->load([
            'customer',
            'user',
            'detailSalesOrder.barang',
            'pengirimanGudang',
        ]);

        return response()->json([
            'status'  => true,
            'message' => 'Status pembayaran Sales Order berhasil diperbarui.',
            'data'    => $salesOrder,
        ], 200);
    }

    // =========================================================================
    // DESTROY — Hapus Sales Order beserta detail item dan pengiriman terkait
    // =========================================================================
    public function destroy(int $id)
    {
        $deleted = DB::transaction(function () use ($id) {
            $salesOrder = SalesOrder::whereKey($id)->lockForUpdate()->first();

            if (!$salesOrder) {
                throw new HttpResponseException(response()->json([
                    'status'  => false,
                    'message' => 'Sales Order tidak ditemukan.',
                ], 404));
            }

            $nomorSo = $salesOrder->nomor_so;

            $salesOrder->detailSalesOrder()->delete();
            $salesOrder->pengirimanGudang()->delete();
            $salesOrder->delete();

            return [
                'id'       => $id,
                'nomor_so' => $nomorSo,
            ];
        });

        return response()->json([
            'status'  => true,
            'message' => "Sales Order {$deleted['nomor_so']} berhasil dihapus.",
            'data'    => $deleted,
        ], 200);
    }

    // =========================================================================
    // PRIVATE — Aturan validasi request (dipakai store & update)
    // =========================================================================
    private function detailRules(?int $ignoreSalesOrderId = null): array
    {
        return [
            'nomor_so'            => [
                'required',
                'string',
                'max:50',
                Rule::unique('sales_orders', 'nomor_so')->ignore($ignoreSalesOrderId),
            ],
            'no_po'               => ['nullable', 'string', 'max:100'],
            'tanggal_so'          => ['required', 'date_format:Y-m-d'],
            'customer_id'         => ['required', 'integer', 'exists:customers,id'],
            'metode_pembayaran'   => ['nullable', 'string', 'max:100'],
            'keterangan'          => ['nullable', 'string'],
            'details'             => ['required', 'array', 'min:1'],
            'details.*.barang_id' => ['required', 'integer', 'exists:barang,id'],
            // 1. Quantity (pcs) opsional jika memesan langsung per pcs;
            //    jika kosong, pakai mode kemasan carton (min 1) & pack
            'details.*.quantity'  => ['nullable', 'numeric', 'gt:0'],
            'details.*.satuan'    => ['nullable', 'in:carton,pack,pcs'],
            'details.*.carton'    => ['required_without:details.*.quantity', 'nullable', 'numeric', 'min:0'],
            'details.*.pack'      => ['required_without:details.*.quantity', 'nullable', 'numeric', 'min:0'],
            // 2. Harga opsional input manual; jika tidak diisi ambil dari master
            'details.*.harga'     => ['nullable', 'numeric', 'gt:0'],
        ];
    }

    private function validationMessages(): array
    {
        return [
            'nomor_so.required' => 'No. Invoice / SO wajib diisi secara manual.',
            'nomor_so.unique'   => 'No. Invoice / SO sudah terdaftar. Gunakan nomor lain.',
        ];
    }

    // =========================================================================
    // PRIVATE — Validasi tidak ada barang_id duplikat dalam satu SO
    // =========================================================================
    private function validasiDuplikasiBarang(array $details): void
    {
        $ids  = array_column($details, 'barang_id');
        $unik = array_unique($ids);

        if (count($ids) !== count($unik)) {
            throw ValidationException::withMessages([
                'details' => 'Terdapat barang yang sama lebih dari satu baris. Gabungkan menjadi satu baris.',
            ]);
        }
    }

    // =========================================================================
    // PRIVATE — Pastikan SO masih bisa diedit / dibatalkan
    // 4. Blokir jika status Cancelled, atau sudah diambil/diproses petugas Gudang
    //    (SO dengan status awal dari Penjualan tanpa tindakan picking/packing Gudang tetap boleh diedit)
    // =========================================================================
    private function pastikanBisaDiedit(SalesOrder $salesOrder): void
    {
        $pengiriman   = $salesOrder->pengirimanGudang;
        $statusGudang = $pengiriman?->status_pengiriman;

        $sudahDiprosesPetugasGudang =
            $pengiriman !== null && (
                $pengiriman->petugas_id !== null ||
                $pengiriman->waktu_picking !== null ||
                $pengiriman->waktu_packing !== null
            );

        $bisaDiedit =
            $salesOrder->status !== 'Cancelled' &&
            !$sudahDiprosesPetugasGudang;

        if (!$bisaDiedit) {
            throw ValidationException::withMessages([
                'status' => $salesOrder->status === 'Cancelled'
                    ? 'Sales Order yang sudah dibatalkan tidak dapat diubah.'
                    : 'Sales Order tidak dapat diubah karena sudah diproses oleh Gudang' .
                        ($statusGudang ? " (status gudang: {$statusGudang})." : '.'),
            ]);
        }
    }

    // =========================================================================
    // PRIVATE — Simpan baris detail dan kembalikan total SO
    // 1. Validasi carton & pack berdasarkan konfigurasi barang
    // 2. Validasi harga > 0, hitung subtotal otomatis
    // $hargaLama diisi saat update agar harga lama bisa dipertahankan
    // =========================================================================
    private function simpanDetails(
        SalesOrder $salesOrder,
        array $details,
        array $hargaLama = []
    ): float {
        $totalSO = 0.0;

        foreach ($details as $index => $detail) {

            /** @var Barang|null $barang */
            $barang = Barang::find($detail['barang_id']);

            if (!$barang) {
                throw ValidationException::withMessages([
                    "details.$index.barang_id" => 'Barang tidak ditemukan.',
                ]);
            }

            // 1. Konfigurasi kemasan: gunakan pack_per_carton & isi_per_pack jika tersedia,
            //    atau fallback ke 1 pack/carton × isi_per_box (@BOX) untuk barang hasil import
            $packPerCarton = ($barang->pack_per_carton && $barang->pack_per_carton >= 1)
                ? (int) $barang->pack_per_carton
                : 1;
            $isiPerPack = ($barang->isi_per_pack && $barang->isi_per_pack >= 1)
                ? (int) $barang->isi_per_pack
                : max(1, (int) ($barang->isi_per_box ?? 1));

            $hasExplicitQty = array_key_exists('quantity', $detail) && $detail['quantity'] !== null;

            if ($hasExplicitQty) {
                $quantity = round((float) $detail['quantity'], 2);
                $pack = (array_key_exists('pack', $detail) && $detail['pack'] !== null)
                    ? round((float) $detail['pack'], 2)
                    : round($quantity / $isiPerPack, 2);
                $carton = (array_key_exists('carton', $detail) && $detail['carton'] !== null)
                    ? round((float) $detail['carton'], 2)
                    : round($pack / $packPerCarton, 2);
                $satuan = strtolower((string) ($detail['satuan'] ?? 'pcs'));
            } else {
                $carton = (int) round((float) ($detail['carton'] ?? 0));
                $pack   = (int) round((float) ($detail['pack'] ?? 0));

                if ($carton < 1) {
                    throw ValidationException::withMessages([
                        "details.$index.carton" =>
                            "Barang [{$barang->kode_barang}]: Carton minimal 1 jika Quantity PCS tidak diisi.",
                    ]);
                }

                // 1. Validasi pack = carton × pack_per_carton
                $packSeharusnya = $carton * $packPerCarton;

                if ($pack !== $packSeharusnya) {
                    throw ValidationException::withMessages([
                        "details.$index.pack" =>
                            "Barang [{$barang->kode_barang}]: Jumlah Pack harus " .
                            "{$packSeharusnya} (= {$carton} Carton × {$packPerCarton} Pack/Carton), " .
                            "bukan {$pack}.",
                    ]);
                }

                // Quantity dalam PCS dihitung otomatis
                $quantity = $pack * $isiPerPack;
                $satuan   = 'pcs';
            }

            // 2. Prioritas harga: input manual → harga lama (update) → harga master
            $harga = $detail['harga'] ?? $hargaLama[$barang->id] ?? $barang->harga;

            if ($harga === null || (float) $harga <= 0) {
                throw ValidationException::withMessages([
                    "details.$index.harga" =>
                        "Harga barang [{$barang->kode_barang}] belum tersedia. " .
                        'Silakan masukkan harga secara manual.',
                ]);
            }

            // 2. Hitung subtotal otomatis (quantity PCS × harga)
            $subtotalDetail = round((float) $quantity * (float) $harga, 2);

            $salesOrder->detailSalesOrder()->create([
                'barang_id'                => $barang->id,
                'quantity'                 => $quantity,
                'satuan'                   => $satuan,
                'carton'                   => $carton,
                'pack'                     => $pack,
                'harga'                    => $harga,
                'subtotal'                 => $subtotalDetail,
                // Snapshot konfigurasi kemasan saat transaksi dibuat
                'pack_per_carton_snapshot' => $packPerCarton,
                'isi_per_pack_snapshot'    => $isiPerPack,
            ]);

            $totalSO += $subtotalDetail;
        }

        return $totalSO;
    }
}
