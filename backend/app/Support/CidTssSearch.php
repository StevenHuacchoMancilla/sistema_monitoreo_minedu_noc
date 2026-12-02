<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Builder;

/**
 * Búsqueda operativa por CID o TSS (current_sequence).
 * Esos dos son los criterios principales en filtros "Buscar".
 */
final class CidTssSearch
{
    /**
     * @return array{needle: string, digits: string, like: string, tss: ?int}
     */
    public static function parse(?string $raw): array
    {
        $needle = trim((string) $raw);
        $digits = preg_replace('/\D+/', '', $needle) ?? '';

        return [
            'needle' => $needle,
            'digits' => $digits,
            'like' => '%'.mb_strtolower($needle).'%',
            'tss' => ($digits !== '' && ctype_digit($digits)) ? (int) $digits : null,
        ];
    }

    /**
     * Un número corto (TSS) no debe arrastrar CIDs o TSS que solo lo contienen en el medio.
     *
     * @param  array{needle: string, digits: string, like: string, tss: ?int}  $parsed
     */
    public static function prefersExact(array $parsed): bool
    {
        return $parsed['digits'] !== ''
            && $parsed['needle'] === $parsed['digits']
            && strlen($parsed['digits']) <= 4;
    }

    /** Incidentes con relaciones school + networkAssignment. */
    public static function constrainIncident(Builder $query, ?string $raw): void
    {
        $p = self::parse($raw);
        if ($p['needle'] === '') {
            return;
        }

        $query->where(function (Builder $q) use ($p) {
            $q->whereHas('networkAssignment', function (Builder $na) use ($p) {
                $na->where(function (Builder $cid) use ($p) {
                    self::whereCid($cid, $p, 'cid');
                });
            })->orWhereHas('school', function (Builder $s) use ($p) {
                $s->where(function (Builder $tss) use ($p) {
                    self::whereTss($tss, $p, 'current_sequence');
                });
            });
        });
    }

    /** Colegios con activeAssignment (CID) + current_sequence (TSS). */
    public static function constrainSchool(Builder $query, ?string $raw): void
    {
        $p = self::parse($raw);
        if ($p['needle'] === '') {
            return;
        }

        $query->where(function (Builder $q) use ($p) {
            $q->whereHas('activeAssignment', function (Builder $a) use ($p) {
                $a->where(function (Builder $cid) use ($p) {
                    self::whereCid($cid, $p, 'cid');
                });
            })->orWhere(function (Builder $tss) use ($p) {
                $tss->where(function (Builder $inner) use ($p) {
                    self::whereTss($inner, $p, 'current_sequence');
                });
            });
        });
    }

    /** NetworkAssignment con school. */
    public static function constrainAssignment(Builder $query, ?string $raw): void
    {
        $p = self::parse($raw);
        if ($p['needle'] === '') {
            return;
        }

        $query->where(function (Builder $q) use ($p) {
            $q->where(function (Builder $cid) use ($p) {
                self::whereCid($cid, $p, 'cid');
            })->orWhereHas('school', function (Builder $s) use ($p) {
                $s->where(function (Builder $tss) use ($p) {
                    self::whereTss($tss, $p, 'current_sequence');
                });
            });
        });
    }

    /** Tickets / filas con columnas propias cid + tss (mantenimientos, snapshots). */
    public static function constrainTicketCidTss(Builder $query, ?string $raw, string $cidColumn = 'cid', string $tssColumn = 'tss'): void
    {
        $p = self::parse($raw);
        if ($p['needle'] === '') {
            return;
        }

        $query->where(function (Builder $q) use ($p, $cidColumn, $tssColumn) {
            $q->where(function (Builder $cid) use ($p, $cidColumn) {
                self::whereCid($cid, $p, $cidColumn);
            })->orWhere(function (Builder $tss) use ($p, $tssColumn) {
                self::whereTss($tss, $p, $tssColumn);
            });
        });
    }

    /** Filas ya mapeadas (Lista LLEE / reportes en memoria). */
    public static function matchesRowCidTss(array $row, ?string $raw): bool
    {
        $p = self::parse($raw);
        if ($p['needle'] === '') {
            return true;
        }

        $cid = mb_strtolower((string) ($row['cid'] ?? ''));
        $needle = mb_strtolower($p['needle']);
        $tss = $row['tss'] ?? $row['n'] ?? $row['current_sequence'] ?? null;
        $tssStr = $tss === null || $tss === '' ? '' : (string) $tss;

        if (self::prefersExact($p)) {
            $digits = $p['digits'];

            return ($cid !== '' && ($cid === $digits || str_starts_with($cid, $digits)))
                || ($tssStr !== '' && ($tssStr === $digits || str_starts_with($tssStr, $digits)));
        }

        if ($cid !== '' && (str_contains($cid, $needle) || ($p['digits'] !== '' && str_contains($cid, $p['digits'])))) {
            return true;
        }
        if ($tssStr === '') {
            return false;
        }
        if ($p['tss'] !== null && (int) $tss === $p['tss']) {
            return true;
        }

        return str_contains(mb_strtolower($tssStr), $needle)
            || ($p['digits'] !== '' && str_contains($tssStr, $p['digits']));
    }

    /**
     * @param  array{needle: string, digits: string, like: string, tss: ?int}  $parsed
     */
    private static function whereCid(Builder $query, array $parsed, string $column): void
    {
        if (self::prefersExact($parsed)) {
            $query->where($column, $parsed['digits'])
                ->orWhere($column, 'like', $parsed['digits'].'%');

            return;
        }

        $query->whereRaw('LOWER(COALESCE('.$column.', \'\')) like ?', [$parsed['like']]);
        if ($parsed['digits'] !== '') {
            $query->orWhere($column, $parsed['digits']);
        }
    }

    /**
     * @param  array{needle: string, digits: string, like: string, tss: ?int}  $parsed
     */
    private static function whereTss(Builder $query, array $parsed, string $column): void
    {
        if (self::prefersExact($parsed)) {
            $query->where($column, $parsed['tss'])
                ->orWhereRaw('CAST('.$column.' AS TEXT) like ?', [$parsed['digits'].'%']);

            return;
        }

        $query->whereRaw('CAST('.$column.' AS TEXT) like ?', [$parsed['like']]);
        if ($parsed['tss'] !== null) {
            $query->orWhere($column, $parsed['tss']);
        }
    }
}
