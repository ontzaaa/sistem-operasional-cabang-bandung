<?php

namespace App\Services;

use App\Models\PengirimanGudang;
use Illuminate\Support\Facades\DB;

class SuratJalanNumberService
{
    private const DEFAULT_LOCK_KEY = 'kiky_surat_jalan_sequence';

    /**
     * Ekstrak nomor Surat Jalan dari format tag "[Surat Jalan: <nomor>]" pada keterangan SO.
     */
    public function extractFromKeterangan(?string $keterangan): ?string
    {
        $raw = trim((string) $keterangan);
        if ($raw === '') {
            return null;
        }

        if (preg_match('/^\[Surat Jalan:\s*([^\]]+)\]/i', $raw, $matches)) {
            $value = trim($matches[1]);
            return $value !== '' ? $value : null;
        }

        return null;
    }

    /**
     * Pastikan format nomor memiliki akhiran angka urut yang valid (mis. SJ-2026-331, SJ-20261229-0002).
     * Mengembalikan array [prefix, digits] atau null jika tidak berakhiran angka.
     */
    public function parseSequentialParts(?string $nomor): ?array
    {
        $trimmed = trim((string) $nomor);
        if ($trimmed === '' || !preg_match('/^(.*?)(\d+)$/', $trimmed, $matches)) {
            return null;
        }

        return [
            'prefix' => $matches[1],
            'digits' => $matches[2],
        ];
    }

    /**
     * Kumpulkan seluruh nomor Surat Jalan yang pernah tercatat agar tidak terjadi duplikasi.
     *
     * @return array<string, bool> Map uppercase nomor => true
     */
    public function collectUsedNumbers(): array
    {
        $used = [];

        $pgNumbers = DB::table('pengiriman_gudang')
            ->whereNotNull('nomor_surat_jalan')
            ->where('nomor_surat_jalan', '!=', '')
            ->pluck('nomor_surat_jalan');

        foreach ($pgNumbers as $num) {
            $clean = trim((string) $num);
            if ($clean !== '') {
                $used[strtoupper($clean)] = true;
            }
        }

        $soKeteranganList = DB::table('sales_orders')
            ->where('keterangan', 'like', '%[Surat Jalan:%')
            ->pluck('keterangan');

        foreach ($soKeteranganList as $ket) {
            $extracted = $this->extractFromKeterangan($ket);
            if ($extracted !== null) {
                $used[strtoupper($extracted)] = true;
            }
        }

        return $used;
    }

    /**
     * Ambil nomor Surat Jalan terakhir yang tercatat valid (berakhiran angka)
     * di tabel pengiriman_gudang maupun sales_orders.keterangan.
     */
    public function getLatestRecorded(): ?string
    {
        $candidates = [];

        $pgRows = DB::table('pengiriman_gudang')
            ->whereNotNull('nomor_surat_jalan')
            ->where('nomor_surat_jalan', '!=', '')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(25)
            ->get(['id', 'nomor_surat_jalan', 'updated_at', 'created_at']);

        foreach ($pgRows as $row) {
            $clean = trim((string) $row->nomor_surat_jalan);
            if ($this->parseSequentialParts($clean) !== null) {
                $candidates[] = [
                    'nomor'     => $clean,
                    'timestamp' => strtotime((string) ($row->updated_at ?? $row->created_at ?? '')) ?: 0,
                    'source'    => 1, // pengiriman_gudang lebih diprioritaskan jika timestamp sama
                    'id'        => (int) $row->id,
                ];
                break;
            }
        }

        $soRows = DB::table('sales_orders')
            ->where('keterangan', 'like', '%[Surat Jalan:%')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(25)
            ->get(['id', 'keterangan', 'updated_at', 'created_at']);

        foreach ($soRows as $row) {
            $extracted = $this->extractFromKeterangan($row->keterangan);
            if ($extracted !== null && $this->parseSequentialParts($extracted) !== null) {
                $candidates[] = [
                    'nomor'     => $extracted,
                    'timestamp' => strtotime((string) ($row->updated_at ?? $row->created_at ?? '')) ?: 0,
                    'source'    => 0,
                    'id'        => (int) $row->id,
                ];
                break;
            }
        }

        if (empty($candidates)) {
            return null;
        }

        usort($candidates, function (array $a, array $b): int {
            if ($a['timestamp'] !== $b['timestamp']) {
                return $b['timestamp'] <=> $a['timestamp'];
            }
            if ($a['source'] !== $b['source']) {
                return $b['source'] <=> $a['source'];
            }
            return $b['id'] <=> $a['id'];
        });

        return $candidates[0]['nomor'];
    }

    /**
     * Hitung nomor Surat Jalan berikutnya dengan meneruskan urutan dari nomor terakhir
     * dan memastikan belum terpakai.
     */
    public function incrementNumber(?string $lastNumber, ?array $usedNumbers = null): string
    {
        $used = $usedNumbers ?? $this->collectUsedNumbers();
        $parsed = $this->parseSequentialParts($lastNumber);

        if ($parsed === null) {
            $prefix = 'SJ-' . now()->format('Y') . '-';
            $padLength = 3;
            $nextNumber = 1;
        } else {
            $prefix = $parsed['prefix'];
            $padLength = strlen($parsed['digits']);
            $nextNumber = ((int) $parsed['digits']) + 1;
        }

        do {
            $candidate = $prefix . str_pad((string) $nextNumber, $padLength, '0', STR_PAD_LEFT);
            $nextNumber++;
        } while (isset($used[strtoupper($candidate)]));

        return $candidate;
    }

    /**
     * Generate nomor Surat Jalan berikutnya dengan advisory lock pada PostgreSQL.
     */
    public function generateNext(): string
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::select('SELECT pg_advisory_xact_lock(?)', [crc32(self::DEFAULT_LOCK_KEY)]);
        }

        $latest = $this->getLatestRecorded();
        $used = $this->collectUsedNumbers();

        return $this->incrementNumber($latest, $used);
    }

    /**
     * Tentukan nomor Surat Jalan untuk record PengirimanGudang:
     * 1. Pertahankan jika sudah ada pada pengiriman_gudang.
     * 2. Gunakan nomor Surat Jalan yang sudah dicatat Penjualan pada sales_orders.keterangan jika valid dan belum dipakai pengiriman lain.
     * 3. Jika belum ada, teruskan urutan dari nomor Surat Jalan terakhir yang tercatat.
     */
    public function resolveForShipment(PengirimanGudang $pengiriman): string
    {
        $existing = trim((string) ($pengiriman->nomor_surat_jalan ?? ''));
        if ($existing !== '') {
            return $existing;
        }

        $fromOrder = $this->extractFromKeterangan($pengiriman->salesOrder?->keterangan);
        if ($fromOrder !== null && $this->parseSequentialParts($fromOrder) !== null) {
            $alreadyTaken = PengirimanGudang::where('nomor_surat_jalan', $fromOrder)
                ->where('id', '!=', $pengiriman->id)
                ->exists();

            if (!$alreadyTaken) {
                return $fromOrder;
            }
        }

        return $this->generateNext();
    }
}
