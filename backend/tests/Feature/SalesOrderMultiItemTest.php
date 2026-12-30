<?php

namespace Tests\Feature;

use App\Models\Barang;
use App\Models\Customer;
use App\Models\PengirimanGudang;
use App\Models\SalesOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Tests\TestCase;

class SalesOrderMultiItemTest extends TestCase
{
    use RefreshDatabase;

    private function createSalesUser(): User
    {
        return User::create([
            'nama_lengkap' => 'Sales Test',
            'username'     => 'sales_test',
            'email'        => 'sales@test.local',
            'password'     => 'password123',
            'divisi'       => 'penjualan',
        ]);
    }

    private function createWarehouseUser(): User
    {
        return User::create([
            'nama_lengkap' => 'Gudang Test',
            'username'     => 'gudang_test',
            'email'        => 'gudang@test.local',
            'password'     => 'password123',
            'divisi'       => 'gudang',
        ]);
    }

    public function test_can_create_and_update_multi_item_sales_order_with_manual_invoice_and_pcs_quantities(): void
    {
        $user = $this->createSalesUser();

        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-001',
            'nama_pelanggan' => 'TOKO KIKY BANDUNG',
            'kota'           => 'Bandung',
        ]);

        $barang1 = Barang::create([
            'kode_barang'     => 'BRG-001',
            'nama_barang'     => 'BUKU TULIS KIKY 38',
            'pack_per_carton' => 10,
            'isi_per_pack'    => 10,
            'isi_per_box'     => 100,
            'harga'           => 3500,
            'quantity'        => 500,
        ]);

        $barang2 = Barang::create([
            'kode_barang'     => 'BRG-002',
            'nama_barang'     => 'MAP KIKY FOLIO',
            'pack_per_carton' => 5,
            'isi_per_pack'    => 12,
            'isi_per_box'     => 60,
            'harga'           => 2000,
            'quantity'        => 300,
        ]);

        // Barang 1 dipesan 1 pcs, Barang 2 dipesan 2 pcs, No. Invoice & No. PO diisi manual oleh Penjualan
        $storeResponse = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'          => '4040999/26',
                'no_po'             => 'PO-4087670',
                'tanggal_so'        => '2026-12-30',
                'customer_id'       => $customer->id,
                'metode_pembayaran' => 'Transfer',
                'keterangan'        => '[Surat Jalan: SJ-2026-332]',
                'details'           => [
                    [
                        'barang_id' => $barang1->id,
                        'quantity'  => 1,
                        'satuan'    => 'pcs',
                        'harga'     => 3500,
                    ],
                    [
                        'barang_id' => $barang2->id,
                        'quantity'  => 2,
                        'satuan'    => 'pcs',
                        'harga'     => 2000,
                    ],
                ],
            ]);

        $storeResponse->assertStatus(201)
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.nomor_so', '4040999/26')
            ->assertJsonPath('data.no_po', 'PO-4087670')
            ->assertJsonCount(2, 'data.detail_sales_order');

        $data = $storeResponse->json('data');
        $this->assertEquals(7500, $data['grand_total']);
        $this->assertEquals(1, $data['detail_sales_order'][0]['quantity']);
        $this->assertEquals(0.1, $data['detail_sales_order'][0]['pack']);
        $this->assertEquals(0.01, $data['detail_sales_order'][0]['carton']);
        $this->assertEquals(3500, $data['detail_sales_order'][0]['subtotal']);

        $this->assertEquals(2, $data['detail_sales_order'][1]['quantity']);
        $this->assertEquals(4000, $data['detail_sales_order'][1]['subtotal']);

        // Update SO: No. Invoice ikut bisa direvisi & Barang 1 jadi 1 box (100 pcs)
        $updateResponse = $this->actingAs($user)
            ->putJson("/api/sales-orders/{$data['id']}", [
                'nomor_so'          => '4040999/26-REV',
                'tanggal_so'        => '2026-12-30',
                'customer_id'       => $customer->id,
                'metode_pembayaran' => 'Transfer',
                'details'           => [
                    [
                        'barang_id' => $barang1->id,
                        'carton'    => 1,
                        'pack'      => 10,
                        'harga'     => 3500,
                    ],
                    [
                        'barang_id' => $barang2->id,
                        'quantity'  => 2,
                        'satuan'    => 'pcs',
                        'harga'     => 2000,
                    ],
                ],
            ]);

        $updateResponse->assertStatus(200)
            ->assertJsonPath('data.nomor_so', '4040999/26-REV')
            ->assertJsonCount(2, 'data.detail_sales_order');

        $updated = $updateResponse->json('data');
        $this->assertEquals(100, $updated['detail_sales_order'][0]['quantity']);
        $this->assertEquals(354000, $updated['grand_total']);
    }

    public function test_requires_manual_unique_invoice_number(): void
    {
        $user = $this->createSalesUser();
        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-003',
            'nama_pelanggan' => 'TOKO MANUAL INV',
        ]);
        $barang = Barang::create([
            'kode_barang'     => 'BRG-004',
            'nama_barang'     => 'KERTAS HVS',
            'pack_per_carton' => 5,
            'isi_per_pack'    => 10,
            'isi_per_box'     => 50,
            'harga'           => 1000,
        ]);

        // Kosong -> wajib ditolak 422
        $missingResponse = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 1,
                        'satuan'    => 'pcs',
                        'harga'     => 1000,
                    ],
                ],
            ]);

        $missingResponse->assertStatus(422)
            ->assertJsonValidationErrors(['nomor_so']);

        // Simpan invoice pertama
        $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'    => 'INV-MANUAL-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 1,
                        'satuan'    => 'pcs',
                        'harga'     => 1000,
                    ],
                ],
            ])
            ->assertStatus(201);

        // Duplikat invoice -> ditolak 422
        $duplicateResponse = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'    => 'INV-MANUAL-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 2,
                        'satuan'    => 'pcs',
                        'harga'     => 1000,
                    ],
                ],
            ]);

        $duplicateResponse->assertStatus(422)
            ->assertJsonValidationErrors(['nomor_so']);
    }

    public function test_surat_jalan_continues_from_latest_recorded_number_across_sales_and_warehouse(): void
    {
        $salesUser = $this->createSalesUser();
        $warehouseUser = $this->createWarehouseUser();

        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-SJ',
            'nama_pelanggan' => 'TOKO SURAT JALAN',
        ]);

        // SO lama dengan SJ valid SJ-2026-331, lalu SO tanpa angka (SJ-2026-) yang harus di-skip
        SalesOrder::create([
            'nomor_so'    => 'INV-OLD-1',
            'tanggal_so'  => '2026-12-29',
            'customer_id' => $customer->id,
            'user_id'     => $salesUser->id,
            'keterangan'  => '[Surat Jalan: SJ-2026-331]',
            'status'      => 'Submitted',
        ]);

        SalesOrder::create([
            'nomor_so'    => 'INV-OLD-BROKEN',
            'tanggal_so'  => '2026-12-29',
            'customer_id' => $customer->id,
            'user_id'     => $salesUser->id,
            'keterangan'  => '[Surat Jalan: SJ-2026-]',
            'status'      => 'Submitted',
        ]);

        // Endpoint next-surat-jalan harus meneruskan dari SJ-2026-331 -> SJ-2026-332
        $nextResponse = $this->actingAs($salesUser)
            ->getJson('/api/sales-orders/next-surat-jalan');

        $nextResponse->assertStatus(200)
            ->assertJsonPath('data.last_no_surat_jalan', 'SJ-2026-331')
            ->assertJsonPath('data.next_no_surat_jalan', 'SJ-2026-332');

        // Buat SO tanpa tag Surat Jalan, lalu Gudang proses sampai Siap_Kirim
        $soWarehouse = SalesOrder::create([
            'nomor_so'    => 'INV-WH-1',
            'tanggal_so'  => '2026-12-30',
            'customer_id' => $customer->id,
            'user_id'     => $salesUser->id,
            'status'      => 'Submitted',
        ]);

        $pengiriman = PengirimanGudang::create([
            'sales_order_id'    => $soWarehouse->id,
            'status_pengiriman' => 'Proses_Packing',
        ]);

        $siapKirimResponse = $this->actingAs($warehouseUser)
            ->patchJson("/api/gudang/pengiriman/{$pengiriman->id}/status", [
                'status_pengiriman' => 'Siap_Kirim',
            ]);

        $siapKirimResponse->assertStatus(200)
            ->assertJsonPath('data.nomor_surat_jalan', 'SJ-2026-332');

        // Endpoint berikutnya otomatis meneruskan ke SJ-2026-333
        $this->actingAs($salesUser)
            ->getJson('/api/sales-orders/next-surat-jalan')
            ->assertStatus(200)
            ->assertJsonPath('data.last_no_surat_jalan', 'SJ-2026-332')
            ->assertJsonPath('data.next_no_surat_jalan', 'SJ-2026-333');
    }

    public function test_rejects_duplicate_barang_in_single_sales_order(): void
    {
        $user = $this->createSalesUser();
        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-002',
            'nama_pelanggan' => 'TOKO DUPLIKAT',
        ]);
        $barang = Barang::create([
            'kode_barang'     => 'BRG-003',
            'nama_barang'     => 'KERTAS KIKY',
            'pack_per_carton' => 10,
            'isi_per_pack'    => 10,
            'isi_per_box'     => 100,
            'harga'           => 5000,
        ]);

        $response = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'    => 'INV-DUP-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 1,
                        'satuan'    => 'pcs',
                        'harga'     => 5000,
                    ],
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 2,
                        'satuan'    => 'pcs',
                        'harga'     => 5000,
                    ],
                ],
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['details']);
    }

    public function test_can_edit_single_item_sales_order(): void
    {
        $user = $this->createSalesUser();
        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-SINGLE',
            'nama_pelanggan' => 'TOKO SATU ITEM',
        ]);
        $barang = Barang::create([
            'kode_barang'     => 'BRG-SINGLE',
            'nama_barang'     => 'BUKU SATU ITEM',
            'pack_per_carton' => 10,
            'isi_per_pack'    => 10,
            'isi_per_box'     => 100,
            'harga'           => 4000,
        ]);

        $created = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'    => 'INV-SINGLE-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 1,
                        'satuan'    => 'pcs',
                        'harga'     => 4000,
                    ],
                ],
            ])
            ->assertStatus(201)
            ->json('data');

        $this->actingAs($user)
            ->getJson("/api/sales-orders/{$created['id']}")
            ->assertStatus(200)
            ->assertJsonCount(1, 'data.detail_sales_order');

        $this->actingAs($user)
            ->putJson("/api/sales-orders/{$created['id']}", [
                'nomor_so'    => 'INV-SINGLE-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 5,
                        'satuan'    => 'pcs',
                        'harga'     => 4000,
                    ],
                ],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.grand_total', 20000)
            ->assertJsonCount(1, 'data.detail_sales_order');

        // Simulasikan Penjualan memilih Status Awal = Selesai (tanpa petugas/picking Gudang): tetap boleh diedit
        $this->actingAs($user)
            ->patchJson("/api/sales-orders/{$created['id']}/status", ['status' => 'Selesai'])
            ->assertStatus(200);

        $this->actingAs($user)
            ->putJson("/api/sales-orders/{$created['id']}", [
                'nomor_so'    => 'INV-SINGLE-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 7,
                        'satuan'    => 'pcs',
                        'harga'     => 4000,
                    ],
                ],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.grand_total', 28000);
    }

    public function test_can_update_sales_order_payment_status(): void
    {
        $user = $this->createSalesUser();
        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-PAY',
            'nama_pelanggan' => 'TOKO PEMBAYARAN',
        ]);
        $barang = Barang::create([
            'kode_barang'     => 'BRG-PAY',
            'nama_barang'     => 'BUKU BAYAR',
            'pack_per_carton' => 10,
            'isi_per_pack'    => 10,
            'isi_per_box'     => 100,
            'harga'           => 5000,
        ]);

        $created = $this->actingAs($user)
            ->postJson('/api/sales-orders', [
                'nomor_so'    => 'INV-PAY-01',
                'tanggal_so'  => '2026-12-30',
                'customer_id' => $customer->id,
                'details'     => [
                    [
                        'barang_id' => $barang->id,
                        'quantity'  => 2,
                        'satuan'    => 'pcs',
                        'harga'     => 5000,
                    ],
                ],
            ])
            ->assertStatus(201)
            ->json('data');

        $this->actingAs($user)
            ->patchJson("/api/sales-orders/{$created['id']}/payment-status", [
                'status_pembayaran' => 'Lunas',
            ])
            ->assertStatus(200)
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.status_pembayaran', 'Lunas');

        $this->actingAs($user)
            ->getJson('/api/sales-orders')
            ->assertStatus(200)
            ->assertJsonPath('data.data.0.status_pembayaran', 'Lunas');

        $this->actingAs($user)
            ->patchJson("/api/sales-orders/{$created['id']}/payment-status", [
                'status_pembayaran' => 'Belum_Lunas',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.status_pembayaran', 'Belum_Lunas');
    }

    public function test_can_import_kiky_jurnal_penjualan_excel_format(): void
    {
        $user = $this->createSalesUser();

        // Invoice yang sudah pernah ada di DB -> harus dilewati, tidak menggagalkan file
        $existingCust = Customer::create([
            'kode_pelanggan' => 'BBBDEXISTING',
            'nama_pelanggan' => 'TOKO EXISTING',
        ]);
        SalesOrder::create([
            'nomor_so'    => '4746000/26',
            'tanggal_so'  => '2026-12-28',
            'customer_id' => $existingCust->id,
            'user_id'     => $user->id,
            'status'      => 'Submitted',
        ]);

        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Sheet1');
        $sheet->fromArray([
            ['JURNAL PENJUALAN BARU ( CABANG : SM BANDUNG)'],
            ['CUSTOMER : , SALES : , TIPE :'],
            ['GROUP    :  ()'],
            ['TANGGAL  : 28-12-2026 s/d 30-12-2026'],
            ['Customer Id', 'Customer Name', 'Kota', 'Invoice', 'Month', 'Detail Date', 'Salesman', 'Item No.', 'Item Desc.', 'Quantity', 'Carton', 'Pack', 'Berat(Kg)', 'Sales Amout', 'Item Price', 'No. PO', 'Keterangan', 'NamaSales'],
            // Retur negatif -> dilewati
            ['BBBDGALMU', 'PT.SUMBER ALFARIA TRIJAYA Tbk', 'BANDUNG', '4013905/26R', 12, '12/30/2026', 'BNI', 'AA62462681', 'A4 KIKY PPR 80 @100', '(12.00)', '(0.48)', '0.00', '6.24', '(232,199.76)', '29,238.41', '4037842/25', 'KEMASAN JELEK', 'NUNGKI'],
            // Invoice sudah ada di DB -> dilewati
            ['BBBDEXISTING', 'TOKO EXISTING', 'BANDUNG', '4746000/26', 12, '12/28/2026', 'BNI', 'AA62462681', 'A4 KIKY PPR 80 @100', 25, 1, 5, 10, 500000, 20000, '4000001', '', 'NUNGKI'],
            // Invoice 1 dengan 2 item berbeda
            ['BBBDRBSHT', 'TK BESAR HATI', 'BANDUNG', '4746918/26', 12, '12/30/2026', 'BSP', 'A624204RTL', 'BX 40 OKEY RETRO LOW', '200.00', '1.00', '20.00', '34.00', '687,987.04', '4,745.00', '4079222', '', 'SUPRANTO'],
            ['BBBDRBSHT', 'TK BESAR HATI', 'BANDUNG', '4746918/26', 12, '12/30/2026', 'BSP', 'AA624105FT', 'BT 58 OKEY MTF KRAFT', '200.00', '1.00', '20.00', '25.00', '706,986.14', '4,860.00', '4079222', '', 'SUPRANTO'],
            // Invoice 2 dengan barang kembar (utama + bonus 0 rupiah) -> digabung
            ['BBBDRDSKA', 'TK.DESKA', 'KAB. BANDUNG', '4746843/26', 12, '12/28/2026', 'BAF', 'AA629481', 'THINWLL 500 PERSG.PJ', '1,500.00', '3.00', '60.00', '42.00', '1,816,682.40', '1,352.00', '4082217', '', 'AFDAL'],
            ['BBBDRDSKA', 'TK.DESKA', 'KAB. BANDUNG', '4746843/26', 12, '12/28/2026', 'BAF', 'AA629481', 'THINWLL 500 PERSG.PJ', '500.00', '1.00', '20.00', '14.00', '0.00', '1,352.00', '4082217', '', 'AFDAL'],
            // Baris JUMLAH -> dilewati
            ['', '', '', '', '', '', '', '', 'JUMLAH', '', 7, 120, 115, '3,211,655.58'],
        ]);

        $tmpPath = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'jurnal_penjualan_test_' . uniqid() . '.xlsx';
        (new Xlsx($spreadsheet))->save($tmpPath);

        try {
            $upload = new UploadedFile(
                $tmpPath,
                'jurnal_penjualan.xlsx',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                null,
                true
            );

            $response = $this->actingAs($user)
                ->postJson('/api/import/sales-orders', [
                    'file_excel' => $upload,
                ]);

            $response->assertStatus(200)
                ->assertJsonPath('status', true)
                ->assertJsonPath('data.total_sales_order', 2)
                ->assertJsonPath('data.total_detail', 3)
                ->assertJsonPath('data.skipped_existing', 1)
                ->assertJsonPath('data.skipped_retur', 1);

            $so1 = SalesOrder::with('detailSalesOrder')->where('nomor_so', '4746918/26')->firstOrFail();
            $this->assertEquals('2026-12-30', $so1->tanggal_so->format('Y-m-d'));
            $this->assertEquals('4079222', $so1->no_po);
            $this->assertNull($so1->keterangan);
            $this->assertCount(2, $so1->detailSalesOrder);
            $this->assertEqualsWithDelta(1394973.18, $so1->grand_total, 0.01);

            $so2 = SalesOrder::with('detailSalesOrder')->where('nomor_so', '4746843/26')->firstOrFail();
            $this->assertEquals('4082217', $so2->no_po);
            $this->assertCount(1, $so2->detailSalesOrder);
            $this->assertEquals(2000, $so2->detailSalesOrder->first()->quantity);
            $this->assertEquals(4, $so2->detailSalesOrder->first()->carton);
            $this->assertEqualsWithDelta(1816682.40, $so2->grand_total, 0.01);

            // Verifikasi juga upload via JSON base64 chunked (<= 20KB per chunk)
            $base64Payload = base64_encode((string) file_get_contents($tmpPath));
            $chunks = str_split($base64Payload, max(100, (int) ceil(strlen($base64Payload) / 3)));
            $uploadId = 'test_chunk_' . uniqid();
            $totalChunks = count($chunks);
            foreach ($chunks as $idx => $chunkData) {
                $chunkRes = $this->actingAs($user)
                    ->postJson('/api/import/sales-orders', [
                        'file_name'    => 'jurnal_penjualan.xlsx',
                        'upload_id'    => $uploadId,
                        'chunk_index'  => $idx,
                        'total_chunks' => $totalChunks,
                        'chunk_data'   => $chunkData,
                    ]);
                if ($idx < $totalChunks - 1) {
                    $chunkRes->assertStatus(200)->assertJsonPath('chunked', true);
                } else {
                    $chunkRes->assertStatus(422)->assertJsonPath('status', false);
                }
            }
        } finally {
            @unlink($tmpPath);
        }
    }

    public function test_can_delete_sales_order_for_penjualan_and_admin_but_not_gudang(): void
    {
        $penjualan = $this->createSalesUser();
        $admin = User::create([
            'nama_lengkap' => 'Admin Test',
            'username'     => 'admin_del_test',
            'email'        => 'admin_del@test.local',
            'password'     => 'password123',
            'divisi'       => 'admin',
        ]);
        $gudang = $this->createWarehouseUser();
        $customer = Customer::create([
            'kode_pelanggan' => 'CUST-DEL',
            'nama_pelanggan' => 'Toko Hapus SO',
            'kota' => 'Bandung',
        ]);
        $barang = Barang::create([
            'kode_barang' => 'BRG-DEL',
            'nama_barang' => 'Kertas Hapus',
            'pack_per_carton' => 10,
            'isi_per_pack' => 10,
            'isi_per_box' => 100,
            'harga' => 1000,
            'quantity' => 50,
            'carton' => 0,
            'pack' => 5,
        ]);

        $createRes = $this->actingAs($penjualan)->postJson('/api/sales-orders', [
            'nomor_so' => 'INV-DEL-001',
            'no_po' => 'PO-DEL-001',
            'tanggal_so' => '2026-12-30',
            'customer_id' => $customer->id,
            'details' => [
                ['barang_id' => $barang->id, 'quantity' => 2, 'carton' => 0, 'pack' => 0.2, 'harga' => 1000],
            ],
        ])->assertStatus(201);

        $soId = $createRes->json('data.id');

        $this->actingAs($gudang)
            ->deleteJson("/api/sales-orders/{$soId}")
            ->assertStatus(403);

        $this->actingAs($penjualan)
            ->deleteJson("/api/sales-orders/{$soId}")
            ->assertStatus(200)
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.id', $soId);

        $this->assertDatabaseMissing('sales_orders', ['id' => $soId]);
        $this->assertDatabaseMissing('detail_sales_orders', ['sales_order_id' => $soId]);
        $this->assertDatabaseMissing('pengiriman_gudang', ['sales_order_id' => $soId]);

        $createAdminRes = $this->actingAs($admin)->postJson('/api/sales-orders', [
            'nomor_so' => 'INV-DEL-002',
            'tanggal_so' => '2026-12-30',
            'customer_id' => $customer->id,
            'details' => [
                ['barang_id' => $barang->id, 'quantity' => 1, 'carton' => 0, 'pack' => 0.1, 'harga' => 1000],
            ],
        ])->assertStatus(201);

        $soAdminId = $createAdminRes->json('data.id');

        $this->actingAs($admin)
            ->deleteJson("/api/sales-orders/{$soAdminId}")
            ->assertStatus(200)
            ->assertJsonPath('status', true);

        $this->actingAs($admin)
            ->deleteJson('/api/sales-orders/999999')
            ->assertStatus(404);
    }
}
