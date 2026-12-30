<?php

namespace App\Imports;

use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Maatwebsite\Excel\Concerns\Importable;
use Maatwebsite\Excel\Concerns\ToCollection;
use Maatwebsite\Excel\Concerns\WithColumnLimit;
use Maatwebsite\Excel\Concerns\WithEvents;
use Maatwebsite\Excel\Concerns\WithReadFilter;
use Maatwebsite\Excel\Events\BeforeSheet;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Reader\IReadFilter;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use RuntimeException;

class SalesOrderImport implements ToCollection, WithEvents, WithColumnLimit, WithReadFilter
{
    use Importable;

    public function endColumn(): string
    {
        return 'AZ';
    }

    public function readFilter(): IReadFilter
    {
        return new class implements IReadFilter {
            public function readCell(string $columnAddress, int $row, string $worksheetName = ''): bool
            {
                return Coordinate::columnIndexFromString($columnAddress) <= 52;
            }
        };
    }

    private string $currentSheetTitle = '';
    private bool $hasMultiSheetTemplate = false;

    /** @var array<int, array<int, mixed>> */
    private array $headers = [];

    /** @var array<int, array<int, mixed>> */
    private array $details = [];

    /** @var array<int, array<string, mixed>> */
    private array $journalRows = [];

    private bool $foundJournalSheet = false;
    private int $skippedReturRows = 0;

    public function registerEvents(): array
    {
        return [
            BeforeSheet::class => function (BeforeSheet $event) {
                $this->currentSheetTitle = trim((string) $event->getSheet()->getDelegate()->getTitle());
            },
        ];
    }

    public function collection(Collection $rows): void
    {
        $title = strtolower($this->currentSheetTitle);

        if ($title === 'header so') {
            $this->hasMultiSheetTemplate = true;
            $this->collectHeaders($rows);
            return;
        }

        if ($title === 'detail so') {
            $this->hasMultiSheetTemplate = true;
            $this->collectDetails($rows);
            return;
        }

        // Format 1-sheet: Laporan Jurnal Penjualan KIKY (mis. Sheet1)
        if (!$this->hasMultiSheetTemplate) {
            $this->collectJournalSheet($rows);
        }
    }

    public function collectHeaders(Collection $rows): void
    {
        $this->headers = $this->cleanRows($rows);
    }

    public function collectDetails(Collection $rows): void
    {
        $this->details = $this->cleanRows($rows);
    }

    private function cleanRows(Collection $rows): array
    {
        return $rows->skip(1)
            ->map(fn ($row) => $row->toArray())
            ->filter(fn ($row) => !empty(trim((string) ($row[0] ?? ''))))
            ->values()
            ->all();
    }

    public function persist(): array
    {
        if ($this->hasMultiSheetTemplate) {
            return $this->persistMultiSheetTemplate();
        }

        if ($this->foundJournalSheet) {
            return $this->persistJournalRows();
        }

        throw new RuntimeException(
            'Format file Excel tidak dikenali. Gunakan sheet "Header SO" & "Detail SO" atau format Jurnal Penjualan KIKY (memiliki kolom Customer Id, Invoice, Detail Date, Item No., Quantity).'
        );
    }

    // =========================================================================
    // FORMAT 1: Template 2-Sheet ("Header SO" & "Detail SO")
    // =========================================================================
    private function persistMultiSheetTemplate(): array
    {
        if (empty($this->headers)) {
            throw new RuntimeException('Sheet Header SO kosong.');
        }

        if (empty($this->details)) {
            throw new RuntimeException('Sheet Detail SO kosong.');
        }

        $headers = [];

        foreach ($this->headers as $index => $row) {
            $data = [
                'nomor_so'          => trim((string) ($row[0] ?? '')),
                'tanggal_so'        => $this->parseDate($row[1] ?? null),
                'kode_pelanggan'    => trim((string) ($row[2] ?? '')),
                'metode_pembayaran' => trim((string) ($row[3] ?? '')),
                'keterangan'        => $row[4] ?? null,
            ];

            $validator = Validator::make($data, [
                'nomor_so'          => 'required|string|max:50',
                'tanggal_so'        => 'required|date',
                'kode_pelanggan'    => 'required|string',
                'metode_pembayaran' => 'required|string|max:50',
            ]);

            if ($validator->fails()) {
                throw ValidationException::withMessages([
                    'Header SO baris ' . ($index + 2) => $validator->errors()->all(),
                ]);
            }

            if (isset($headers[$data['nomor_so']])) {
                throw new RuntimeException(
                    'Nomor SO duplikat dalam Excel: ' . $data['nomor_so']
                );
            }

            $headers[$data['nomor_so']] = $data;
        }

        $details = [];
        $kodeBarang = [];

        foreach ($this->details as $index => $row) {
            $data = [
                'nomor_so'    => trim((string) ($row[0] ?? '')),
                'kode_barang' => trim((string) ($row[1] ?? '')),
                'quantity'    => $row[2] ?? null,
                'satuan'      => strtoupper(trim((string) ($row[3] ?? ''))),
                'harga'       => $row[4] ?? null,
            ];

            $validator = Validator::make($data, [
                'nomor_so'    => 'required|string',
                'kode_barang' => 'required|string',
                'quantity'    => 'required|numeric|gt:0',
                'satuan'      => 'required|in:CARTON,PACK,PCS',
                'harga'       => 'required|numeric|min:0',
            ]);

            if ($validator->fails()) {
                throw ValidationException::withMessages([
                    'Detail SO baris ' . ($index + 2) => $validator->errors()->all(),
                ]);
            }

            if (!isset($headers[$data['nomor_so']])) {
                throw new RuntimeException(
                    'Nomor SO tidak ditemukan pada Header SO: ' . $data['nomor_so']
                );
            }

            $kodeBarang[] = $data['kode_barang'];
            $details[] = $data;
        }

        $nomorSO = array_keys($headers);

        $existingSO = DB::table('sales_orders')
            ->whereIn('nomor_so', $nomorSO)
            ->pluck('nomor_so')
            ->all();

        if (!empty($existingSO)) {
            throw new RuntimeException(
                'Nomor SO sudah terdaftar: ' . implode(', ', $existingSO)
            );
        }

        $customers = DB::table('customers')
            ->whereIn('kode_pelanggan', array_unique(array_column($headers, 'kode_pelanggan')))
            ->pluck('id', 'kode_pelanggan')
            ->all();

        $barangs = DB::table('barang')
            ->whereIn('kode_barang', array_unique($kodeBarang))
            ->get(['id', 'kode_barang', 'isi_per_box', 'pack_per_carton', 'isi_per_pack'])
            ->keyBy('kode_barang');

        foreach ($headers as $nomor => $header) {
            if (!isset($customers[$header['kode_pelanggan']])) {
                throw new RuntimeException('Pelanggan tidak ditemukan: ' . $header['kode_pelanggan']);
            }
        }

        foreach ($details as $detail) {
            if (!isset($barangs[$detail['kode_barang']])) {
                throw new RuntimeException('Barang tidak ditemukan: ' . $detail['kode_barang']);
            }
        }

        $totalPerSO = [];
        foreach ($details as $detail) {
            $subtotal = (float) $detail['quantity'] * (float) $detail['harga'];
            $nomor = $detail['nomor_so'];
            $totalPerSO[$nomor] = ($totalPerSO[$nomor] ?? 0) + $subtotal;
        }

        foreach ($headers as $nomor => $header) {
            if (!isset($totalPerSO[$nomor])) {
                throw new RuntimeException('Sales Order tidak memiliki detail: ' . $nomor);
            }
        }

        return DB::transaction(function () use (
            $headers,
            $details,
            $customers,
            $barangs,
            $totalPerSO
        ) {
            $orderIds = [];
            $createdBy = Auth::id();

            foreach ($headers as $nomor => $header) {
                $total = $totalPerSO[$nomor];

                $orderIds[$nomor] = DB::table('sales_orders')->insertGetId([
                    'nomor_so'          => $nomor,
                    'tanggal_so'        => $header['tanggal_so'],
                    'customer_id'       => $customers[$header['kode_pelanggan']],
                    'user_id'           => $createdBy,
                    'metode_pembayaran' => $header['metode_pembayaran'],
                    'status'            => 'Submitted',
                    'subtotal'          => $total,
                    'grand_total'       => $total,
                    'keterangan'        => $header['keterangan'],
                    'created_at'        => now(),
                    'updated_at'        => now(),
                ]);
            }

            $insertDetails = [];

            foreach ($details as $detail) {
                $barang = $barangs->get($detail['kode_barang']);
                $harga = (float) $detail['harga'];
                $quantity = (float) $detail['quantity'];
                $satuan = strtolower($detail['satuan']);

                $packPerCarton = ($barang->pack_per_carton && $barang->pack_per_carton >= 1)
                    ? (int) $barang->pack_per_carton
                    : 1;
                $isiPerPack = ($barang->isi_per_pack && $barang->isi_per_pack >= 1)
                    ? (int) $barang->isi_per_pack
                    : max(1, (int) ($barang->isi_per_box ?? 1));

                $qtyInt = (int) round($quantity);
                [$carton, $pack] = match ($satuan) {
                    'carton' => [$qtyInt, $qtyInt * $packPerCarton],
                    'pack'   => [intdiv($qtyInt, $packPerCarton), $qtyInt],
                    default  => [intdiv(intdiv($qtyInt, $isiPerPack), $packPerCarton), intdiv($qtyInt, $isiPerPack)],
                };

                $insertDetails[] = [
                    'sales_order_id'           => $orderIds[$detail['nomor_so']],
                    'barang_id'                => $barang->id,
                    'quantity'                 => $quantity,
                    'satuan'                   => $satuan,
                    'carton'                   => $carton,
                    'pack'                     => $pack,
                    'harga'                    => $harga,
                    'subtotal'                 => $quantity * $harga,
                    'pack_per_carton_snapshot' => $packPerCarton,
                    'isi_per_pack_snapshot'    => $isiPerPack,
                    'created_at'               => now(),
                    'updated_at'               => now(),
                ];
            }

            foreach (array_chunk($insertDetails, 500) as $chunk) {
                DB::table('detail_sales_orders')->insert($chunk);
            }

            return [
                'total_sales_order' => count($headers),
                'total_detail'      => count($details),
                'skipped_existing'  => 0,
                'skipped_retur'     => 0,
            ];
        }, 3);
    }

    // =========================================================================
    // FORMAT 2: Laporan Jurnal Penjualan KIKY (1 Sheet)
    // =========================================================================
    private function collectJournalSheet(Collection $rows): void
    {
        $rowArray = $rows->map(fn ($r) => $r->toArray())->values()->all();
        $headerRowIndex = null;
        $columnMap = [];

        $maxScan = min(25, count($rowArray));
        for ($i = 0; $i < $maxScan; $i++) {
            $map = $this->detectJournalHeaderColumns($rowArray[$i] ?? []);
            if ($map !== null) {
                $headerRowIndex = $i;
                $columnMap = $map;
                break;
            }
        }

        if ($headerRowIndex === null) {
            return;
        }

        $this->foundJournalSheet = true;

        for ($i = $headerRowIndex + 1; $i < count($rowArray); $i++) {
            $row = $rowArray[$i] ?? [];
            $get = fn (string $key): mixed => isset($columnMap[$key]) ? ($row[$columnMap[$key]] ?? null) : null;

            $nomorSo = trim((string) ($get('nomor_so') ?? ''));
            $kodeBarang = trim((string) ($get('kode_barang') ?? ''));
            $namaBarang = trim((string) ($get('nama_barang') ?? ''));
            $kodePelanggan = trim((string) ($get('kode_pelanggan') ?? ''));

            // Lewati baris kosong atau baris JUMLAH / TOTAL di akhir tabel
            if ($nomorSo === '' || $kodeBarang === '' || in_array(strtoupper($namaBarang), ['JUMLAH', 'TOTAL'], true)) {
                continue;
            }

            $quantity = $this->parseSignedNumber($get('quantity'));
            $carton = $this->parseSignedNumber($get('carton'));
            $pack = $this->parseSignedNumber($get('pack'));
            $salesAmount = $this->parseSignedNumber($get('sales_amount'));
            $harga = $this->parseSignedNumber($get('harga'));

            // Lewati baris retur / pembatalan (Quantity <= 0 atau Sales Amount negatif, mis. invoice *R)
            if ($quantity <= 0 || $salesAmount < 0) {
                $this->skippedReturRows++;
                continue;
            }

            $rawDate = $get('tanggal_so');
            $tanggalSo = $this->parseDate($rawDate) ?? now()->format('Y-m-d');

            $this->journalRows[] = [
                'nomor_so'       => $nomorSo,
                'tanggal_so'     => $tanggalSo,
                'kode_pelanggan' => $kodePelanggan !== '' ? $kodePelanggan : 'UMUM',
                'nama_pelanggan' => trim((string) ($get('nama_pelanggan') ?? '')) ?: ($kodePelanggan ?: 'Pelanggan Umum'),
                'kota'           => trim((string) ($get('kota') ?? '')) ?: null,
                'kode_barang'    => $kodeBarang,
                'nama_barang'    => $namaBarang !== '' ? $namaBarang : $kodeBarang,
                'kode_induk'     => trim((string) ($get('kode_induk') ?? '')) ?: null,
                'gudang'         => trim((string) ($get('gudang') ?? '')) ?: null,
                'quantity'       => round($quantity, 2),
                'carton'         => round(max(0.0, $carton), 2),
                'pack'           => round(max(0.0, $pack), 2),
                'subtotal'       => round($salesAmount, 2),
                'harga'          => round(max(0.0, $harga), 2),
                'no_po'          => trim((string) ($get('no_po') ?? '')),
                'keterangan'     => trim((string) ($get('keterangan') ?? '')),
                'nama_sales'     => trim((string) ($get('nama_sales') ?? '')),
            ];
        }
    }

    private function detectJournalHeaderColumns(array $row): ?array
    {
        $aliases = [
            'kode_pelanggan' => ['customerid', 'kodepelanggan', 'koderelasi'],
            'nama_pelanggan' => ['customername', 'namapelanggan', 'namatoko'],
            'kota'           => ['kota', 'city', 'kabupaten'],
            'nomor_so'       => ['invoice', 'noinvoice', 'noso', 'nomorso'],
            'tanggal_so'     => ['detaildate', 'tanggalso', 'tanggal', 'date'],
            'kode_barang'    => ['itemno', 'kodebarang', 'kode'],
            'nama_barang'    => ['itemdesc', 'namabarang', 'deskripsi'],
            'quantity'       => ['quantity', 'qty', 'jumlah'],
            'carton'         => ['carton', 'box'],
            'pack'           => ['pack'],
            'sales_amount'   => ['salesamout', 'salesamount', 'subtotal', 'nilaijual'],
            'harga'          => ['itemprice', 'harga', 'hargasatuan'],
            'no_po'          => ['nopo', 'po'],
            'keterangan'     => ['keterangan', 'notes', 'catatan'],
            'nama_sales'     => ['namasales', 'salesman', 'sales'],
            'kode_induk'     => ['induk', 'kdinduk', 'kodeinduk'],
            'gudang'         => ['gudang'],
        ];

        $map = [];
        foreach ($row as $colIndex => $cellValue) {
            $normalized = preg_replace('/[^a-z0-9]+/', '', strtolower(trim((string) $cellValue)));
            if ($normalized === '') {
                continue;
            }
            foreach ($aliases as $field => $keys) {
                if (!isset($map[$field]) && in_array($normalized, $keys, true)) {
                    $map[$field] = $colIndex;
                    break;
                }
            }
        }

        if (isset($map['nomor_so'], $map['kode_barang']) && (isset($map['kode_pelanggan']) || isset($map['nama_pelanggan']))) {
            return $map;
        }

        return null;
    }

    private function persistJournalRows(): array
    {
        if (empty($this->journalRows)) {
            if ($this->skippedReturRows > 0) {
                throw new RuntimeException(
                    "Tidak ada baris transaksi penjualan positif untuk diimpor ({$this->skippedReturRows} baris retur/negatif dilewati)."
                );
            }
            throw new RuntimeException('Tidak ada baris data Sales Order yang valid pada file Excel.');
        }

        // Kelompokkan baris per nomor Invoice (nomor_so) dan gabungkan barang yang sama
        $grouped = [];
        foreach ($this->journalRows as $row) {
            $nomor = $row['nomor_so'];
            if (!isset($grouped[$nomor])) {
                $grouped[$nomor] = [
                    'nomor_so'       => $nomor,
                    'no_po'          => $row['no_po'] !== '' ? $row['no_po'] : null,
                    'tanggal_so'     => $row['tanggal_so'],
                    'kode_pelanggan' => $row['kode_pelanggan'],
                    'nama_pelanggan' => $row['nama_pelanggan'],
                    'kota'           => $row['kota'],
                    'keterangan'     => $row['keterangan'] !== '' ? $row['keterangan'] : null,
                    'nama_sales'     => $row['nama_sales'],
                    'items'          => [],
                ];
            } else {
                if ($grouped[$nomor]['no_po'] === null && $row['no_po'] !== '') {
                    $grouped[$nomor]['no_po'] = $row['no_po'];
                }
                if ($grouped[$nomor]['keterangan'] === null && $row['keterangan'] !== '') {
                    $grouped[$nomor]['keterangan'] = $row['keterangan'];
                }
            }

            $kodeBrg = $row['kode_barang'];
            if (!isset($grouped[$nomor]['items'][$kodeBrg])) {
                $grouped[$nomor]['items'][$kodeBrg] = [
                    'kode_barang' => $kodeBrg,
                    'nama_barang' => $row['nama_barang'],
                    'kode_induk'  => $row['kode_induk'],
                    'gudang'      => $row['gudang'],
                    'quantity'    => $row['quantity'],
                    'carton'      => $row['carton'],
                    'pack'        => $row['pack'],
                    'subtotal'    => $row['subtotal'],
                    'harga'       => $row['harga'],
                ];
            } else {
                // Gabungkan baris barang kembar dalam 1 invoice (mis. baris utama + baris bonus 0 rupiah)
                $grouped[$nomor]['items'][$kodeBrg]['quantity'] = round($grouped[$nomor]['items'][$kodeBrg]['quantity'] + $row['quantity'], 2);
                $grouped[$nomor]['items'][$kodeBrg]['carton'] = round($grouped[$nomor]['items'][$kodeBrg]['carton'] + $row['carton'], 2);
                $grouped[$nomor]['items'][$kodeBrg]['pack'] = round($grouped[$nomor]['items'][$kodeBrg]['pack'] + $row['pack'], 2);
                $grouped[$nomor]['items'][$kodeBrg]['subtotal'] = round($grouped[$nomor]['items'][$kodeBrg]['subtotal'] + $row['subtotal'], 2);
                if ($grouped[$nomor]['items'][$kodeBrg]['harga'] <= 0 && $row['harga'] > 0) {
                    $grouped[$nomor]['items'][$kodeBrg]['harga'] = $row['harga'];
                }
            }
        }

        // Lewati Invoice yang sudah terdaftar di database alih-alih menggagalkan seluruh file
        $allNomorSO = array_keys($grouped);
        $existingSOMap = array_flip(
            DB::table('sales_orders')
                ->whereIn('nomor_so', $allNomorSO)
                ->pluck('nomor_so')
                ->all()
        );

        $toInsert = [];
        $skippedExisting = 0;
        foreach ($grouped as $nomor => $order) {
            if (isset($existingSOMap[$nomor])) {
                $skippedExisting++;
                continue;
            }
            $toInsert[$nomor] = $order;
        }

        if (empty($toInsert)) {
            throw new RuntimeException(
                "Semua Sales Order pada file ini ({$skippedExisting} invoice) sudah terdaftar di database."
            );
        }

        $result = DB::transaction(function () use ($toInsert, $skippedExisting) {
            $now = now();
            $fallbackUserId = Auth::id();

            // Peta nama sales ke users.id (case-insensitive)
            $usersByName = DB::table('users')
                ->get(['id', 'nama_lengkap'])
                ->mapWithKeys(fn ($u) => [strtoupper(trim((string) $u->nama_lengkap)) => (int) $u->id])
                ->all();

            // Pastikan seluruh customer ada di database (buat otomatis jika ada toko baru)
            $neededCustomerCodes = array_values(array_unique(array_column($toInsert, 'kode_pelanggan')));
            $existingCustomers = DB::table('customers')
                ->whereIn('kode_pelanggan', $neededCustomerCodes)
                ->pluck('id', 'kode_pelanggan')
                ->all();

            $customersByUpper = [];
            foreach ($existingCustomers as $code => $id) {
                $customersByUpper[strtoupper(trim((string) $code))] = (int) $id;
            }

            foreach ($toInsert as $order) {
                $codeKey = strtoupper($order['kode_pelanggan']);
                if (!isset($customersByUpper[$codeKey])) {
                    $newId = DB::table('customers')->insertGetId([
                        'kode_pelanggan' => $order['kode_pelanggan'],
                        'nama_pelanggan' => $order['nama_pelanggan'],
                        'kota'           => $order['kota'],
                        'created_at'     => $now,
                        'updated_at'     => $now,
                    ]);
                    $customersByUpper[$codeKey] = $newId;
                }
            }

            // Pastikan seluruh barang ada di database (buat otomatis jika ada SKU baru)
            $neededBarangCodes = [];
            foreach ($toInsert as $order) {
                foreach ($order['items'] as $item) {
                    $neededBarangCodes[$item['kode_barang']] = $item;
                }
            }

            $existingBarangs = DB::table('barang')
                ->whereIn('kode_barang', array_keys($neededBarangCodes))
                ->get(['id', 'kode_barang', 'isi_per_box', 'pack_per_carton', 'isi_per_pack'])
                ->keyBy(fn ($b) => strtoupper(trim((string) $b->kode_barang)));

            foreach ($neededBarangCodes as $code => $sampleItem) {
                $upperCode = strtoupper($code);
                if (!$existingBarangs->has($upperCode)) {
                    $isiBox = ($sampleItem['carton'] > 0 && $sampleItem['quantity'] > 0)
                        ? max(1, (int) round($sampleItem['quantity'] / $sampleItem['carton']))
                        : 1;
                    $newBarangId = DB::table('barang')->insertGetId([
                        'kode_barang'     => $code,
                        'kode_induk'      => $sampleItem['kode_induk'],
                        'nama_barang'     => $sampleItem['nama_barang'],
                        'isi_per_box'     => $isiBox,
                        'pack_per_carton' => 1,
                        'isi_per_pack'    => $isiBox,
                        'gudang'          => $sampleItem['gudang'] ?: 'B205',
                        'quantity'        => 0,
                        'carton'          => 0,
                        'pack'            => 0,
                        'pcs'             => 0,
                        'nilai_stock'     => 0,
                        'harga'           => $sampleItem['harga'],
                        'created_at'      => $now,
                        'updated_at'      => $now,
                    ]);
                    $existingBarangs->put($upperCode, (object) [
                        'id'              => $newBarangId,
                        'kode_barang'     => $code,
                        'isi_per_box'     => $isiBox,
                        'pack_per_carton' => 1,
                        'isi_per_pack'    => $isiBox,
                    ]);
                }
            }

            $insertDetails = [];
            $insertedOrdersCount = 0;

            foreach ($toInsert as $order) {
                $totalSO = round(array_reduce(
                    $order['items'],
                    fn (float $sum, array $item) => $sum + (float) $item['subtotal'],
                    0.0
                ), 2);

                $salesUserId = $usersByName[strtoupper($order['nama_sales'])] ?? $fallbackUserId;
                $customerId = $customersByUpper[strtoupper($order['kode_pelanggan'])];

                $salesOrderId = DB::table('sales_orders')->insertGetId([
                    'nomor_so'          => $order['nomor_so'],
                    'no_po'             => $order['no_po'],
                    'tanggal_so'        => $order['tanggal_so'],
                    'customer_id'       => $customerId,
                    'user_id'           => $salesUserId,
                    'metode_pembayaran' => null,
                    'status'            => 'Submitted',
                    'subtotal'          => $totalSO,
                    'grand_total'       => $totalSO,
                    'keterangan'        => $order['keterangan'],
                    'created_at'        => $now,
                    'updated_at'        => $now,
                ]);

                $insertedOrdersCount++;

                foreach ($order['items'] as $item) {
                    $barang = $existingBarangs->get(strtoupper($item['kode_barang']));
                    $packPerCarton = ($barang->pack_per_carton && $barang->pack_per_carton >= 1)
                        ? (int) $barang->pack_per_carton
                        : 1;
                    $isiPerPack = ($barang->isi_per_pack && $barang->isi_per_pack >= 1)
                        ? (int) $barang->isi_per_pack
                        : max(1, (int) ($barang->isi_per_box ?? 1));

                    $insertDetails[] = [
                        'sales_order_id'           => $salesOrderId,
                        'barang_id'                => $barang->id,
                        'quantity'                 => $item['quantity'],
                        'satuan'                   => 'pcs',
                        'carton'                   => $item['carton'],
                        'pack'                     => $item['pack'],
                        'harga'                    => $item['harga'],
                        'subtotal'                 => $item['subtotal'],
                        'pack_per_carton_snapshot' => $packPerCarton,
                        'isi_per_pack_snapshot'    => $isiPerPack,
                        'created_at'               => $now,
                        'updated_at'               => $now,
                    ];
                }
            }

            foreach (array_chunk($insertDetails, 500) as $chunk) {
                DB::table('detail_sales_orders')->insert($chunk);
            }

            return [
                'total_sales_order' => $insertedOrdersCount,
                'total_detail'      => count($insertDetails),
                'skipped_existing'  => $skippedExisting,
                'skipped_retur'     => $this->skippedReturRows,
            ];
        }, 3);

        return $result;
    }

    private function parseSignedNumber(mixed $value): float
    {
        if ($value === null || $value === '') {
            return 0.0;
        }
        if (is_int($value) || is_float($value)) {
            return (float) $value;
        }

        $str = trim((string) $value);
        if ($str === '' || $str === '-') {
            return 0.0;
        }

        $isNegative = false;
        if (str_starts_with($str, '(') && str_ends_with($str, ')')) {
            $isNegative = true;
            $str = trim(substr($str, 1, -1));
        } elseif (str_starts_with($str, '-')) {
            $isNegative = true;
            $str = ltrim($str, '-');
        }

        // Hapus pemisah ribuan koma format US/Excel (mis. 1,816,682.40)
        $clean = str_replace(',', '', $str);
        if (!is_numeric($clean)) {
            $clean = preg_replace('/[^0-9.]/', '', $clean);
        }

        $num = is_numeric($clean) ? (float) $clean : 0.0;
        return $isNegative ? -$num : $num;
    }

    private function parseDate(mixed $value): ?string
    {
        if (empty($value)) {
            return null;
        }

        if (is_numeric($value)) {
            return ExcelDate::excelToDateTimeObject((float) $value)->format('Y-m-d');
        }

        $str = trim((string) $value);
        if ($str === '') {
            return null;
        }

        if (preg_match('/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/', $str, $m)) {
            $first = (int) $m[1];
            $second = (int) $m[2];
            $year = (int) $m[3];
            if ($first <= 12 && $second <= 31) {
                return sprintf('%04d-%02d-%02d', $year, $first, $second);
            }
            return sprintf('%04d-%02d-%02d', $year, $second, $first);
        }

        try {
            return Carbon::parse($str)->format('Y-m-d');
        } catch (\Throwable) {
            throw new RuntimeException("Format tanggal SO tidak valid: {$value}");
        }
    }
}

class SalesOrderHeaderSheet implements ToCollection
{
    public function __construct(
        private SalesOrderImport $parent
    ) {}

    public function collection(Collection $rows): void
    {
        $this->parent->collectHeaders($rows);
    }
}

class SalesOrderDetailSheet implements ToCollection
{
    public function __construct(
        private SalesOrderImport $parent
    ) {}

    public function collection(Collection $rows): void
    {
        $this->parent->collectDetails($rows);
    }
}
