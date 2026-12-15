<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Imports\BarangImport;
use App\Imports\SalesOrderImport;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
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

        $request->validate([
            'file_excel' => 'required|file|mimes:xlsx,xls|max:10240',
        ]);

        try {
            $import = new SalesOrderImport();

            Excel::import(
                $import,
                $request->file('file_excel')
            );

            $result = $import->persist();

            return response()->json([
                'status'  => true,
                'message' => 'Import Sales Order berhasil.',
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

        $request->validate([
            'file_excel' => 'required|file|mimes:xlsx,xls,csv|max:10240',
        ]);

        try {
            $import = new BarangImport();

            Excel::import(
                $import,
                $request->file('file_excel')
            );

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
