<?php

namespace App\Models;

use App\Enums\ListaLleeEstado;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ListaLleeDayRow extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'outage_at' => 'datetime',
            'lista_estado' => ListaLleeEstado::class,
        ];
    }

    /**
     * null = regla automática. El cast boolean de Eloquent convierte null en false.
     */
    protected function incluirReporte(): Attribute
    {
        return Attribute::make(
            get: static function (mixed $value): ?bool {
                if ($value === null || $value === '') {
                    return null;
                }

                return filter_var($value, FILTER_VALIDATE_BOOLEAN);
            },
            set: static fn (mixed $value): ?bool => $value === null ? null : (bool) $value,
        );
    }

    public function day(): BelongsTo
    {
        return $this->belongsTo(ListaLleeDay::class, 'lista_llee_day_id');
    }

    public function incident(): BelongsTo
    {
        return $this->belongsTo(Incident::class);
    }
}
