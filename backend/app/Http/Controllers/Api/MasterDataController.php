<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Barang;
use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class MasterDataController extends Controller
{
    // =========================================================================
    // CUSTOMERS — Daftar pelanggan (untuk dropdown & tabel master)
    // =========================================================================
    public function customers(Request $request)
    {
        $validated = $request->validate([
            'search'   => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:500'],
            'limit'    => ['nullable', 'integer', 'min:1', 'max:5000'],
        ]);

        $search = $validated['search'] ?? null;

        $query = Customer::query()
            ->when($search, function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('kode_pelanggan', 'ILIKE', "%{$search}%")
                        ->orWhere('nama_pelanggan', 'ILIKE', "%{$search}%")
                        ->orWhere('kota', 'ILIKE', "%{$search}%");
                });
            })
            ->select(
                'id',
                'kode_pelanggan',
                'nama_pelanggan',
                'alamat',
                'kota',
                'no_telepon',
                'email'
            )
            ->orderBy('nama_pelanggan');

        if (!empty($validated['per_page'])) {
            $customers = $query->paginate((int) $validated['per_page']);
        } else {
            if (!empty($validated['limit'])) {
                $query->limit((int) $validated['limit']);
            }
            $customers = $query->get();
        }

        return response()->json([
            'status' => true,
            'data'   => $customers,
        ]);
    }

    // =========================================================================
    // STORE CUSTOMER — Tambah pelanggan baru (auto-generate kode jika kosong)
    // =========================================================================
    public function storeCustomer(Request $request)
    {
        $validated = $request->validate([
            'kode_pelanggan' => ['nullable', 'string', 'max:50', 'unique:customers,kode_pelanggan'],
            'nama_pelanggan' => ['required', 'string', 'max:255'],
            'alamat'         => ['nullable', 'string', 'max:255'],
            'kota'           => ['nullable', 'string', 'max:100'],
            'no_telepon'     => ['nullable', 'string', 'max:30'],
            'email'          => ['nullable', 'email', 'max:255'],
        ]);

        $normalizedNama = preg_replace('/\s+/', ' ', trim($validated['nama_pelanggan']));
        $duplicateNama = Customer::whereRaw('LOWER(TRIM(nama_pelanggan)) = ?', [mb_strtolower($normalizedNama)])->exists();
        if ($duplicateNama) {
            return response()->json([
                'status'  => false,
                'message' => 'Nama toko / pelanggan sudah terdaftar di database.',
                'errors'  => [
                    'nama_pelanggan' => ['Nama toko / pelanggan tidak boleh ganda.'],
                ],
            ], 422);
        }

        $customer = DB::transaction(function () use ($validated, $normalizedNama) {
            $kode = $validated['kode_pelanggan'] ?? null;

            if (empty($kode)) {
                $kode = $this->generateKodePelanggan();
            }

            return Customer::create([
                'kode_pelanggan' => trim($kode),
                'nama_pelanggan' => $normalizedNama,
                'alamat'         => $validated['alamat'] ?? null,
                'kota'           => $validated['kota'] ?? null,
                'no_telepon'     => $validated['no_telepon'] ?? null,
                'email'          => $validated['email'] ?? null,
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => 'Pelanggan berhasil ditambahkan.',
            'data'    => $customer,
        ], 201);
    }

    // =========================================================================
    // UPDATE CUSTOMER — Perbarui data pelanggan
    // =========================================================================
    public function updateCustomer(Request $request, int $id)
    {
        $customer = Customer::find($id);

        if (!$customer) {
            return response()->json([
                'status'  => false,
                'message' => 'Pelanggan tidak ditemukan.',
            ], 404);
        }

        $validated = $request->validate([
            'kode_pelanggan' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('customers', 'kode_pelanggan')->ignore($customer->id),
            ],
            'nama_pelanggan' => ['required', 'string', 'max:255'],
            'alamat'         => ['nullable', 'string', 'max:255'],
            'kota'           => ['nullable', 'string', 'max:100'],
            'no_telepon'     => ['nullable', 'string', 'max:30'],
            'email'          => ['nullable', 'email', 'max:255'],
        ]);

        $normalizedNama = preg_replace('/\s+/', ' ', trim($validated['nama_pelanggan']));
        $duplicateNama = Customer::where('id', '!=', $customer->id)
            ->whereRaw('LOWER(TRIM(nama_pelanggan)) = ?', [mb_strtolower($normalizedNama)])
            ->exists();
        if ($duplicateNama) {
            return response()->json([
                'status'  => false,
                'message' => 'Nama toko / pelanggan sudah digunakan oleh data lain.',
                'errors'  => [
                    'nama_pelanggan' => ['Nama toko / pelanggan tidak boleh ganda.'],
                ],
            ], 422);
        }

        $customer->update([
            'kode_pelanggan' => isset($validated['kode_pelanggan'])
                ? trim($validated['kode_pelanggan'])
                : $customer->kode_pelanggan,
            'nama_pelanggan' => $normalizedNama,
            'alamat'         => $validated['alamat'] ?? null,
            'kota'           => $validated['kota'] ?? null,
            'no_telepon'     => $validated['no_telepon'] ?? null,
            'email'          => $validated['email'] ?? null,
        ]);

        return response()->json([
            'status'  => true,
            'message' => 'Data pelanggan berhasil diperbarui.',
            'data'    => $customer->fresh(),
        ], 200);
    }

    // =========================================================================
    // BARANG — Daftar barang lengkap dengan info kemasan dan stok
    // =========================================================================
    public function barang(Request $request)
    {
        $validated = $request->validate([
            'search'          => ['nullable', 'string', 'max:100'],
            'gudang'          => ['nullable', 'string', 'max:50'],
            'hanya_siap_jual' => ['nullable'],
            'per_page'        => ['nullable', 'integer', 'min:1', 'max:500'],
            'limit'           => ['nullable', 'integer', 'min:1', 'max:5000'],
        ]);

        $search = $validated['search'] ?? null;
        $gudang = $validated['gudang'] ?? null;
        $hanyaSiapJual = filter_var(
            $request->query('hanya_siap_jual', false),
            FILTER_VALIDATE_BOOLEAN
        );

        $query = Barang::query()
            ->when($search, function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('kode_barang', 'ILIKE', "%{$search}%")
                        ->orWhere('nama_barang', 'ILIKE', "%{$search}%");
                });
            })
            ->when($gudang, function ($query, $gudang) {
                $query->where('gudang', $gudang);
            })
            ->when($hanyaSiapJual, function ($query) {
                $query->where('pack_per_carton', '>=', 1)
                    ->where('isi_per_pack', '>=', 1);
            })
            ->select(
                'id',
                'kode_barang',
                'nama_barang',
                'gudang',
                'lokasi_rak',
                'isi_per_box',
                'pack_per_carton',
                'isi_per_pack',
                'quantity',
                'carton',
                'pack',
                'pcs',
                'harga'
            )
            ->orderBy('nama_barang');

        if (!empty($validated['per_page'])) {
            $barang = $query->paginate((int) $validated['per_page']);
        } else {
            if (!empty($validated['limit'])) {
                $query->limit((int) $validated['limit']);
            }
            $barang = $query->get();
        }

        return response()->json([
            'status' => true,
            'data'   => $barang,
        ]);
    }

    // =========================================================================
    // UPDATE BARANG — Atur konfigurasi kemasan (pack/carton, isi/pack) & harga
    // =========================================================================
    public function updateBarang(Request $request, int $id)
    {
        $barang = Barang::find($id);

        if (!$barang) {
            return response()->json([
                'status'  => false,
                'message' => 'Barang tidak ditemukan.',
            ], 404);
        }

        $validated = $request->validate([
            'pack_per_carton' => ['required', 'integer', 'min:1'],
            'isi_per_pack'    => ['required', 'integer', 'min:1'],
            'harga'           => ['nullable', 'numeric', 'min:0'],
            'lokasi_rak'      => ['nullable', 'string', 'max:100'],
        ]);

        $updateData = [
            'pack_per_carton' => (int) $validated['pack_per_carton'],
            'isi_per_pack'    => (int) $validated['isi_per_pack'],
        ];

        if (array_key_exists('harga', $validated) && $validated['harga'] !== null) {
            $updateData['harga'] = (float) $validated['harga'];
        }

        if (array_key_exists('lokasi_rak', $validated)) {
            $updateData['lokasi_rak'] = $validated['lokasi_rak'];
        }

        $barang->update($updateData);

        return response()->json([
            'status'  => true,
            'message' => 'Konfigurasi barang berhasil diperbarui.',
            'data'    => $barang->fresh(),
        ], 200);
    }

    // =========================================================================
    // PRIVATE — Generate kode pelanggan otomatis (CUST-0001)
    // =========================================================================
    private function generateKodePelanggan(): string
    {
        $prefix = 'CUST-';

        DB::select('SELECT pg_advisory_xact_lock(?)', [crc32($prefix)]);

        $maxNomor = Customer::where('kode_pelanggan', 'like', $prefix . '%')
            ->pluck('kode_pelanggan')
            ->map(function ($kode) use ($prefix) {
                $suffix = substr($kode, strlen($prefix));
                return ctype_digit($suffix) ? (int) $suffix : 0;
            })
            ->max() ?? 0;

        return $prefix . str_pad($maxNomor + 1, 4, '0', STR_PAD_LEFT);
    }
}
