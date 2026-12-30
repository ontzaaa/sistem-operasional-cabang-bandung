<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Imports\BarangImport;
use App\Imports\SalesOrderImport;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Maatwebsite\Excel\Facades\Excel;
use PDOException;
use RuntimeException;
use Throwable;

class ImportController extends Controller
{
    /**
     * Import Data Sales Order dari Excel
     * POST /api/import/sales-orders
     */
    public function importSalesOrder(Request $request): JsonResponse
    {
        set_time_limit(300);
        @ini_set('memory_limit', '512M');

        Log::info('Import Sales Order dimulai', [
            'has_file'    => $request->hasFile('file_excel'),
            'has_base64'  => $request->filled('file_base64'),
            'chunk_index' => $request->input('chunk_index'),
            'file_name'   => $request->input('file_name'),
        ]);

        try {
            $import = new SalesOrderImport();
            $completed = $this->runExcelImport($request, $import, ['xlsx', 'xls', 'csv']);

            if (!$completed) {
                return response()->json([
                    'status'      => true,
                    'chunked'     => true,
                    'chunk_index' => (int) $request->input('chunk_index', 0),
                ], 200);
            }

            $result = $import->persist();

            $parts = [
                "Berhasil mengimpor {$result['total_sales_order']} Sales Order ({$result['total_detail']} detail barang) ke database.",
            ];
            if (!empty($result['skipped_existing'])) {
                $parts[] = "{$result['skipped_existing']} invoice dilewati karena sudah terdaftar.";
            }
            if (!empty($result['skipped_retur'])) {
                $parts[] = "{$result['skipped_retur']} baris retur/negatif dilewati.";
            }

            return response()->json([
                'status'  => true,
                'message' => implode(' ', $parts),
                'data'    => $result,
            ], 200);
        } catch (Throwable $e) {
            return $this->handleImportException(
                $e,
                'Import Sales Order gagal',
                'Import Sales Order gagal.',
                'Terjadi kesalahan saat import.'
            );
        }
    }

    /**
     * Import Data Stok Barang dari Excel
     * POST /api/import/barang
     */
    public function importBarang(Request $request): JsonResponse
    {
        set_time_limit(300);
        @ini_set('memory_limit', '512M');

        try {
            $import = new BarangImport();
            $completed = $this->runExcelImport($request, $import, ['xlsx', 'xls', 'csv']);

            if (!$completed) {
                return response()->json([
                    'status'      => true,
                    'chunked'     => true,
                    'chunk_index' => (int) $request->input('chunk_index', 0),
                ], 200);
            }

            return response()->json([
                'status'  => true,
                'message' => 'Data stok barang berhasil diimpor!',
                'data'    => $import->getStats(),
            ], 200);
        } catch (Throwable $e) {
            return $this->handleImportException(
                $e,
                'Import Barang gagal',
                'Gagal mengimpor data barang.',
                'Terjadi kesalahan saat memproses file Excel.'
            );
        }
    }

    /**
     * Jalankan Excel::import dari:
     * 1) Chunked JSON base64 (<= 20 KB per POST agar aman dari batas buffer 32 KB PHP CLI server)
     * 2) Single-shot JSON base64 (file_base64)
     * 3) Multipart FormData (file_excel)
     *
     * Mengembalikan false jika masih menunggu chunk berikutnya, true jika import selesai dieksekusi.
     *
     * @param array<int, string> $allowedExtensions
     */
    private function runExcelImport(Request $request, object $import, array $allowedExtensions): bool
    {
        $importDir = storage_path('app/private/imports');
        File::ensureDirectoryExists($importDir);

        // Pastikan PhpSpreadsheet / ZipArchive memakai direktori temp yang writable
        if (!@is_writable(sys_get_temp_dir())) {
            @putenv("TMP={$importDir}");
            @putenv("TEMP={$importDir}");
            @putenv("TMPDIR={$importDir}");
            @ini_set('sys_temp_dir', $importDir);
        }

        if ($request->filled('upload_id') && $request->has('chunk_data')) {
            $validated = $request->validate([
                'upload_id'    => ['required', 'string', 'max:80'],
                'chunk_index'  => ['required', 'integer', 'min:0'],
                'total_chunks' => ['required', 'integer', 'min:1', 'max:2000'],
                'chunk_data'   => ['required', 'string'],
                'file_name'    => ['nullable', 'string', 'max:255'],
            ]);

            $safeId = preg_replace('/[^a-zA-Z0-9_-]/', '', $validated['upload_id']);
            if ($safeId === '') {
                throw new RuntimeException('ID unggahan tidak valid.');
            }

            $chunkIndex = (int) $validated['chunk_index'];
            $totalChunks = (int) $validated['total_chunks'];
            $chunkPath = $importDir . DIRECTORY_SEPARATOR . 'chunk_' . $safeId . '.b64';

            if ($chunkIndex === 0) {
                @unlink($chunkPath);
            }

            file_put_contents($chunkPath, $validated['chunk_data'], FILE_APPEND);

            if ($chunkIndex < $totalChunks - 1) {
                return false;
            }

            try {
                $fullBase64 = (string) file_get_contents($chunkPath);
            } finally {
                @unlink($chunkPath);
            }

            $this->importFromBase64($import, $fullBase64, (string) ($validated['file_name'] ?? 'import.xlsx'), $allowedExtensions, $importDir);
            return true;
        }

        if ($request->filled('file_base64')) {
            $validated = $request->validate([
                'file_base64' => ['required', 'string'],
                'file_name'   => ['nullable', 'string', 'max:255'],
            ]);

            $this->importFromBase64(
                $import,
                $validated['file_base64'],
                (string) ($validated['file_name'] ?? 'import.xlsx'),
                $allowedExtensions,
                $importDir
            );
            return true;
        }

        $request->validate([
            'file_excel' => 'required|file|mimes:' . implode(',', $allowedExtensions) . '|max:20480',
        ]);

        Excel::import($import, $request->file('file_excel'));
        return true;
    }

    /**
     * @param array<int, string> $allowedExtensions
     */
    private function importFromBase64(
        object $import,
        string $rawBase64,
        string $fileName,
        array $allowedExtensions,
        string $importDir
    ): void {
        if (str_contains($rawBase64, ',')) {
            $rawBase64 = substr($rawBase64, strpos($rawBase64, ',') + 1);
        }

        $binary = base64_decode($rawBase64, true);
        if ($binary === false || $binary === '') {
            throw new RuntimeException('Data file Excel (base64) tidak valid atau kosong.');
        }

        if (strlen($binary) > 20 * 1024 * 1024) {
            throw ValidationException::withMessages([
                'file_excel' => ['Ukuran file Excel maksimal 20 MB.'],
            ]);
        }

        $ext = strtolower(pathinfo($fileName !== '' ? $fileName : 'import.xlsx', PATHINFO_EXTENSION));
        if ($ext === '' || !in_array($ext, $allowedExtensions, true)) {
            throw ValidationException::withMessages([
                'file_excel' => ['Format file harus berupa ' . implode(', ', $allowedExtensions) . '.'],
            ]);
        }

        $tempPath = $importDir . DIRECTORY_SEPARATOR . 'excel_' . Str::uuid() . '.' . $ext;
        file_put_contents($tempPath, $binary);

        try {
            // Deteksi format otomatis PhpSpreadsheet (menangani xlsx, xls, html-xls, xml, csv)
            Excel::import($import, $tempPath);
        } finally {
            @unlink($tempPath);
        }
    }

    private function handleImportException(
        Throwable $e,
        string $logContext,
        string $userMessage,
        string $fallbackError
    ): JsonResponse {
        if ($e instanceof ValidationException) {
            return response()->json([
                'status'  => false,
                'message' => 'Validasi data Excel gagal.',
                'errors'  => $e->errors(),
            ], 422);
        }

        if ($e instanceof RuntimeException && !($e instanceof QueryException) && !($e instanceof PDOException)) {
            return response()->json([
                'status'  => false,
                'message' => $e->getMessage(),
            ], 422);
        }

        Log::error($logContext, [
            'error' => $e->getMessage(),
            'file'  => $e->getFile(),
            'line'  => $e->getLine(),
        ]);

        return response()->json([
            'status'  => false,
            'message' => $userMessage,
            'error'   => config('app.debug') ? $e->getMessage() : $fallbackError,
        ], 500);
    }
}
