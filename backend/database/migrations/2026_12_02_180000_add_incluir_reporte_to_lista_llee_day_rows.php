<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lista_llee_day_rows', function (Blueprint $table) {
            if (! Schema::hasColumn('lista_llee_day_rows', 'incluir_reporte')) {
                $table->boolean('incluir_reporte')->nullable()->after('lista_estado');
            }
        });
    }

    public function down(): void
    {
        Schema::table('lista_llee_day_rows', function (Blueprint $table) {
            if (Schema::hasColumn('lista_llee_day_rows', 'incluir_reporte')) {
                $table->dropColumn('incluir_reporte');
            }
        });
    }
};
