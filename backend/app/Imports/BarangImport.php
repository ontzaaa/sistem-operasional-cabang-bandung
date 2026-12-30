<?php

namespace App\Imports;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Maatwebsite\Excel\Concerns\ToCollection;
use Maatwebsite\Excel\Concerns\WithColumnLimit;
use Maatwebsite\Excel\Concerns\WithEvents;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Concerns\WithReadFilter;
use Maatwebsite\Excel\Events\AfterImport;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Reader\IReadFilter;
use RuntimeException;

class BarangImport implements ToCollection, WithHeadingRow, WithEvents, WithColumnLimit, WithReadFilter
{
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

    /** @var array<string, array<string, mixed>> */
    private array $items = [];

    /** @var array<string, array<int, string>> */
    private array $errors = [];

    private int $sheetsProcessed = 0;
    private int $barisDiproses = 0;

    public function headingRow(): int
    {
        return 5; // Membaca header di baris ke-4 Excel
    }

    public function registerEvents(): array
    {
        return [
            AfterImport::class => function () {
                $this->persist();
            },
        ];
    }

    public function collection(Collection $rows): void
    {
        $this->sheetsProcessed++;

        foreach ($rows as $index => $row) {
            $excelRow = $this->headingRow() + 1 + $index;
            $kode = $this->cleanString($row['kode'] ?? null);

            // Lewati baris kosong, baris JUMLAH / TOTAL, atau baris harga tanpa kode
            if ($kode === null) {
                continue;
            }

            $no = $this->cleanString($row['no'] ?? null);
            $nama = $this->cleanString($row['nama'] ?? null);

            // Lewati baris subheader kategori (mis. SCHOOL, JASA, PLASTIK, JASA-ALFA)
            // yang memiliki KODE tetapi NO. dan NAMA kosong
            if ($no === null && $nama === null) {
                continue;
            }

            if ($nama === null) {
                $this->errors["Baris {$excelRow}"][] = "Nama barang wajib diisi untuk kode [{$kode}].";
                continue;
            }

            $this->barisDiproses++;

            $lokasi = $this->cleanString($row['lokasi'] ?? null);
            $quantity = $this->parseInt($row['quantity'] ?? null, 0);
            $carton = $this->parseInt($row['carton'] ?? null, 0);
            $pack = $this->parseInt($row['pack'] ?? null, 0);
            $pcs = $this->parseInt($row['pcs'] ?? null, 0);
            $nilaiStock = $this->parseDecimal($row['nilai_stock'] ?? null, 0.0);
            $packPerCarton = $this->parseNullablePositiveInt($row['pack_per_carton'] ?? null);
            $isiPerPack = $this->parseNullablePositiveInt($row['isi_per_pack'] ?? null);

            // Jika kode barang muncul lebih dari sekali (mis. beda LOKASI rak),
            // akumulasikan stoknya agar tidak saling menimpa
            if (isset($this->items[$kode])) {
                $this->items[$kode]['quantity'] += $quantity;
                $this->items[$kode]['carton'] += $carton;
                $this->items[$kode]['pack'] += $pack;
                $this->items[$kode]['pcs'] += $pcs;
                $this->items[$kode]['nilai_stock'] = round($this->items[$kode]['nilai_stock'] + $nilaiStock, 2);

                if ($lokasi !== null) {
                    $existingLokasi = $this->items[$kode]['lokasi_rak'];
                    $lokasiList = $existingLokasi !== null ? explode(', ', $existingLokasi) : [];
                    if (!in_array($lokasi, $lokasiList, true)) {
                        $lokasiList[] = $lokasi;
                        $this->items[$kode]['lokasi_rak'] = implode(', ', $lokasiList);
                    }
                }

                if ($packPerCarton !== null) {
                    $this->items[$kode]['pack_per_carton'] = $packPerCarton;
                }
                if ($isiPerPack !== null) {
                    $this->items[$kode]['isi_per_pack'] = $isiPerPack;
                }

                continue;
            }

            $this->items[$kode] = [
                'kode_barang'     => $kode,
                'kode_induk'      => $this->cleanString($row['kdinduk'] ?? null),
                'nama_barang'     => $nama,
                'isi_per_box'     => $this->parseInt($row['box'] ?? $row['at_box'] ?? $row['isi_per_box'] ?? null, 1, 1),
                'pack_per_carton' => $packPerCarton,
                'isi_per_pack'    => $isiPerPack,
                'gudang'          => $this->cleanString($row['gudang'] ?? null) ?? 'BDG',
                'lokasi_rak'      => $lokasi,
                'quantity'        => $quantity,
                'carton'          => $carton,
                'pack'            => $pack,
                'pcs'             => $pcs,
                'nilai_stock'     => $nilaiStock,
                'harga'           => $this->parseDecimal($row['harga'] ?? null, 0.0),
                'harga_trt'       => $this->parseDecimal($row['harga_trt'] ?? null, 0.0),
                'harga_mtb'       => $this->parseDecimal($row['harga_mtb'] ?? null, 0.0),
                'harga_msp'       => $this->parseDecimal($row['harga_msp'] ?? null, 0.0),
            ];
        }
    }

    public function persist(): void
    {
        if (!empty($this->errors)) {
            throw ValidationException::withMessages($this->errors);
        }

        if (empty($this->items)) {
            throw new RuntimeException('Data barang pada file Excel kosong atau kolom KODE tidak ditemukan.');
        }

        $this->disambiguateDuplicateNames();

        $now = now();
        $rowsWithPack = [];
        $rowsWithoutPack = [];

        foreach ($this->items as $item) {
            $row = $item + [
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if ($item['pack_per_carton'] !== null || $item['isi_per_pack'] !== null) {
                $rowsWithPack[] = $row;
            } else {
                unset($row['pack_per_carton'], $row['isi_per_pack']);
                $rowsWithoutPack[] = $row;
            }
        }

        $baseUpdateColumns = [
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
        ];

        DB::transaction(function () use ($rowsWithPack, $rowsWithoutPack, $baseUpdateColumns) {
            foreach (array_chunk($rowsWithoutPack, 500) as $chunk) {
                DB::table('barang')->upsert($chunk, ['kode_barang'], $baseUpdateColumns);
            }

            if (!empty($rowsWithPack)) {
                $packUpdateColumns = array_merge($baseUpdateColumns, ['pack_per_carton', 'isi_per_pack']);
                foreach (array_chunk($rowsWithPack, 500) as $chunk) {
                    DB::table('barang')->upsert($chunk, ['kode_barang'], $packUpdateColumns);
                }
            }
        }, 3);
    }

    public function getStats(): array
    {
        return [
            'total_barang'   => count($this->items),
            'total_baris'    => $this->barisDiproses,
            'total_sheet'    => $this->sheetsProcessed,
        ];
    }

    private function disambiguateDuplicateNames(): void
    {
        $normLoose = static fn (string $name): string => preg_replace('/[^A-Z0-9]/', '', strtoupper(trim($name))) ?? '';

        $incomingKodes = array_keys($this->items);
        $usedLooseNames = [];

        $existingOtherNames = DB::table('barang')
            ->whereNotIn('kode_barang', $incomingKodes)
            ->pluck('nama_barang');
        foreach ($existingOtherNames as $existingName) {
            $usedLooseNames[$normLoose((string) $existingName)] = true;
        }

        $groups = [];
        foreach ($this->items as $kode => $item) {
            $groups[$normLoose((string) $item['nama_barang'])][] = $kode;
        }

        foreach ($groups as $baseKey => $kodes) {
            if (count($kodes) === 1 && !isset($usedLooseNames[$baseKey])) {
                $usedLooseNames[$baseKey] = true;
                continue;
            }

            sort($kodes);
            $boxSizes = array_unique(array_map(fn (string $k) => (int) $this->items[$k]['isi_per_box'], $kodes));
            $useBoxDiff = count($boxSizes) > 1;

            foreach ($kodes as $idx => $kode) {
                $baseName = $this->items[$kode]['nama_barang'];
                if ($idx === 0 && !isset($usedLooseNames[$baseKey]) && !$useBoxDiff) {
                    $usedLooseNames[$baseKey] = true;
                    continue;
                }

                $candidate = $useBoxDiff
                    ? "{$baseName} (@{$this->items[$kode]['isi_per_box']})"
                    : "{$baseName} ({$kode})";

                if (isset($usedLooseNames[$normLoose($candidate)])) {
                    $candidate = "{$baseName} ({$kode})";
                }

                $this->items[$kode]['nama_barang'] = $candidate;
                $usedLooseNames[$normLoose($candidate)] = true;
            }
        }
    }

    private function cleanString(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }

    private function parseInt(mixed $value, int $default = 0, ?int $min = null): int
    {
        $numeric = $this->normalizeNumber($value);
        if ($numeric === null) {
            return $default;
        }

        $intVal = (int) round($numeric);

        return $min !== null ? max($min, $intVal) : $intVal;
    }

    private function parseNullablePositiveInt(mixed $value): ?int
    {
        $numeric = $this->normalizeNumber($value);
        if ($numeric === null) {
            return null;
        }

        $intVal = (int) round($numeric);

        return $intVal >= 1 ? $intVal : null;
    }

    private function parseDecimal(mixed $value, float $default = 0.0): float
    {
        $numeric = $this->normalizeNumber($value);

        return $numeric === null ? $default : round($numeric, 2);
    }

    private function normalizeNumber(mixed $value): ?float
    {
        if ($value === null) {
            return null;
        }

        if (is_int($value) || is_float($value)) {
            return (float) $value;
        }

        $cleaned = trim((string) $value);
        if ($cleaned === '') {
            return null;
        }

        // Hapus pemisah ribuan koma jika format angka seperti "1,250.50" atau "1,250"
        $cleaned = str_replace(',', '', $cleaned);

        return is_numeric($cleaned) ? (float) $cleaned : null;
    }
}