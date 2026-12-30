<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('sales_orders', 'status_pembayaran')) {
            Schema::table('sales_orders', function (Blueprint $table) {
                $table->string('status_pembayaran', 50)->default('Belum_Lunas')->after('status');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('sales_orders', 'status_pembayaran')) {
            Schema::table('sales_orders', function (Blueprint $table) {
                $table->dropColumn('status_pembayaran');
            });
        }
    }
};
