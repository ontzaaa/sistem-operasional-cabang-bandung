<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('sales_orders', 'no_po')) {
            Schema::table('sales_orders', function (Blueprint $table) {
                $table->string('no_po', 100)->nullable()->after('nomor_so');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('sales_orders', 'no_po')) {
            Schema::table('sales_orders', function (Blueprint $table) {
                $table->dropColumn('no_po');
            });
        }
    }
};
