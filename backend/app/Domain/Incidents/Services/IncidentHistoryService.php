<?php

namespace App\Domain\Incidents\Services;

use App\Domain\Incidents\Support\IncidentCaseStatus;
use App\Domain\Incidents\Support\OutageDuration;
use App\Domain\Incidents\Support\RootCauseLegend;
use App\Models\IncidentManagement;
use App\Domain\Monitoring\PRTG\Support\PrtgOperationalLocation;
use App\Enums\AuditModule;
use App\Enums\AuditSource;
use App\Enums\FollowupStatus;
use App\Enums\ListaLleeEstado;
use App\Enums\ManagementClassification;
use App\Enums\ManagementScope;
use App\Enums\MineduReason;
use App\Enums\MonitoringStatus;
use App\Models\Incident;
use App\Models\ListaLleeDayRow;
use App\Models\IncidentUpdate;
use App\Models\PrtgSensor;
use App\Models\School;
use App\Models\ServiceTicket;
use App\Models\TrackingRecord;
use App\Services\AuditLogger;
use App\Support\OperationalTime;
use Carbon\Carbon;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

class IncidentHistoryService
{
    /**
     * @param  array<string, mixed>  $filters
     * @return array{data: list<array<string, mixed>>, meta: array<string, mixed>, filters: array<string, mixed>, stats: array<string, mixed>}
     */
    public function listSchools(array $filters): array
    {
        $perPage = (int) ($filters['per_page'] ?? 25);
        $perPage = max(1, min(100, $perPage));
        $page = max(1, (int) ($filters['page'] ?? 1));
        $search = trim((string) ($filters['q'] ?? $filters['search'] ?? ''));
        $provincia = trim((string) ($filters['provincia'] ?? ''));
        $distrito = trim((string) ($filters['distrito'] ?? ''));
        $tecnologia = trim((string) ($filters['tecnologia'] ?? ''));
        $currentStatus = strtoupper(trim((string) ($filters['current_status'] ?? '')));

        [$downtimeSql, $downtimeBindings] = $this->downtimeSecondsExpression();

        $agg = Incident::query()
            ->select([
                'school_id',
                DB::raw('count(*) as caidas'),
                DB::raw('sum(case when recovered_at is not null then 1 else 0 end) as recuperaciones'),
                DB::raw('sum(case when recovered_at is null then 1 else 0 end) as activas'),
                DB::raw('max(started_at) as ultima_caida'),
                DB::raw('max(recovered_at) as ultima_recuperacion'),
            ])
            ->selectRaw("sum({$downtimeSql}) as downtime_seconds", $downtimeBindings)
            ->groupBy('school_id');

        $pings = PrtgSensor::query()
            ->where('name', 'Ping')
            ->whereNotNull('network_assignment_id')
            ->select('network_assignment_id', DB::raw('max(normalized_status) as ping_status'))
            ->groupBy('network_assignment_id');

        $schoolQuery = School::query()
            ->joinSub($agg, 'incident_stats', function ($join) {
                $join->on('schools.id', '=', 'incident_stats.school_id');
            })
            ->leftJoin('network_assignments as na', function ($join) {
                $join->on('na.school_id', '=', 'schools.id')->where('na.is_active', true);
            })
            ->leftJoinSub($pings, 'ping', 'ping.network_assignment_id', '=', 'na.id')
            ->select([
                'schools.id as school_id',
                'schools.local_educativo',
                'schools.codigo_local',
                'schools.current_sequence',
                'schools.energy_type',
                'schools.provincia as admin_provincia',
                'schools.distrito as admin_distrito',
                'na.cid',
                'na.tecnologia_acceso',
                'na.prtg_province',
                'na.prtg_district',
                'na.id as assignment_id',
                'incident_stats.caidas',
                'incident_stats.recuperaciones',
                'incident_stats.activas',
                'incident_stats.ultima_caida',
                'incident_stats.ultima_recuperacion',
                'incident_stats.downtime_seconds',
                'ping.ping_status',
            ]);

        if ($search !== '') {
            $p = \App\Support\CidTssSearch::parse($search);
            $short = \App\Support\CidTssSearch::prefersExact($p);
            $schoolQuery->where(function (Builder $q) use ($p, $short) {
                $q->where(function (Builder $cid) use ($p, $short) {
                    if ($short) {
                        $cid->where('na.cid', $p['digits'])
                            ->orWhere('na.cid', 'like', $p['digits'].'%');

                        return;
                    }
                    $cid->whereRaw('lower(coalesce(na.cid, \'\')) like ?', [$p['like']]);
                    if ($p['digits'] !== '') {
                        $cid->orWhere('na.cid', $p['digits']);
                    }
                })->orWhere(function (Builder $tss) use ($p, $short) {
                    if ($short) {
                        $tss->where('schools.current_sequence', $p['tss'])
                            ->orWhereRaw('CAST(schools.current_sequence AS TEXT) like ?', [$p['digits'].'%']);

                        return;
                    }
                    $tss->whereRaw('CAST(schools.current_sequence AS TEXT) like ?', [$p['like']]);
                    if ($p['tss'] !== null) {
                        $tss->orWhere('schools.current_sequence', $p['tss']);
                    }
                });
            });
            $rank = $p['digits'] !== '' ? $p['digits'] : $p['needle'];
            $schoolQuery->orderByRaw(
                'case when na.cid = ? then 0 when schools.current_sequence = ? then 1 when CAST(schools.current_sequence AS TEXT) like ? then 2 when coalesce(na.cid, \'\') like ? then 3 else 4 end',
                [$rank, $p['tss'] ?? -1, $rank.'%', $rank.'%']
            );
        }

        $schoolQuery
            ->orderByDesc('incident_stats.caidas')
            ->orderBy('schools.local_educativo');
        if ($provincia !== '') {
            $schoolQuery->whereRaw('upper(coalesce(na.prtg_province, \'\')) = ?', [mb_strtoupper($provincia)]);
        }
        if ($distrito !== '') {
            $schoolQuery->whereRaw('upper(coalesce(na.prtg_district, \'\')) = ?', [mb_strtoupper($distrito)]);
        }
        if ($tecnologia !== '') {
            $schoolQuery->whereRaw('upper(coalesce(na.tecnologia_acceso, \'\')) = ?', [mb_strtoupper($tecnologia)]);
        }

        if ($currentStatus === MonitoringStatus::SinDatos->value) {
            $schoolQuery->where(function (Builder $q) {
                $q->whereNull('ping.ping_status')->orWhere('ping.ping_status', MonitoringStatus::SinDatos->value);
            });
        } elseif ($currentStatus !== '') {
            $schoolQuery->where('ping.ping_status', $currentStatus);
        }

        $paginator = $schoolQuery->paginate($perPage, ['*'], 'page', $page);

        $rows = collect($paginator->items())->map(function ($row) {
            $province = PrtgOperationalLocation::clean($row->prtg_province)
                ?? PrtgOperationalLocation::clean($row->admin_provincia);
            $district = PrtgOperationalLocation::clean($row->prtg_district)
                ?? PrtgOperationalLocation::clean($row->admin_distrito);
            $seconds = max(0, (int) round((float) ($row->downtime_seconds ?? 0)));

            return [
                'school_id' => (int) $row->school_id,
                'cid' => $row->cid,
                'tss' => $row->current_sequence !== null ? (int) $row->current_sequence : null,
                'energy_type' => $row->energy_type,
                'local_educativo' => $row->local_educativo,
                'codigo_local' => $row->codigo_local,
                'provincia' => $province,
                'distrito' => $district,
                'tecnologia' => $row->tecnologia_acceso,
                'caidas' => (int) $row->caidas,
                'recuperaciones' => (int) $row->recuperaciones,
                'activas' => (int) $row->activas,
                'estado_actual' => $row->ping_status ?: MonitoringStatus::SinDatos->value,
                'ultima_caida' => $this->toIso($row->ultima_caida),
                'ultima_recuperacion' => $this->toIso($row->ultima_recuperacion),
                'tiempo_total_caido_segundos' => $seconds,
                'tiempo_total_caido' => OutageDuration::human($seconds),
            ];
        })->values()->all();

        $totals = Incident::query()
            ->selectRaw('count(*) as total')
            ->selectRaw('sum(case when recovered_at is not null then 1 else 0 end) as recuperadas')
            ->toBase()
            ->first();
        $totalIncidents = (int) ($totals->total ?? 0);
        $recoveredIncidents = (int) ($totals->recuperadas ?? 0);

        return [
            'data' => $rows,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'filters' => $this->catalogFilters($provincia),
            'stats' => [
                'colegios_con_historial' => $paginator->total(),
                'incidencias_historicas' => $totalIncidents,
                'recuperadas' => $recoveredIncidents,
                'activas' => $totalIncidents - $recoveredIncidents,
            ],
        ];
    }

    /**
     * Segundos caídos por fila (activa = hasta ahora), portable pgsql/sqlite.
     *
     * @return array{0: string, 1: list<string>}
     */
    private function downtimeSecondsExpression(): array
    {
        $now = now()->format('Y-m-d H:i:s');

        if (DB::connection()->getDriverName() === 'pgsql') {
            $end = 'coalesce(recovered_at, cast(? as timestamp))';
            $diff = "extract(epoch from ({$end} - started_at))";
        } else {
            $end = 'coalesce(recovered_at, ?)';
            $diff = "(julianday({$end}) - julianday(started_at)) * 86400";
        }

        return [
            "case when started_at is not null and {$end} > started_at then {$diff} else 0 end",
            [$now, $now],
        ];
    }

    private function toIso(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return Carbon::parse((string) $value)->toIso8601String();
    }

    /**
     * @return array<string, mixed>
     */
    public function schoolOverview(School $school): array
    {
        $school->loadMissing(['activeAssignment']);
        $assignment = $school->activeAssignment;
        $ping = $assignment
            ? PrtgSensor::query()
                ->where('network_assignment_id', $assignment->id)
                ->where('name', 'Ping')
                ->first()
            : null;

        $incidents = Incident::query()
            ->where('school_id', $school->id)
            ->with(['serviceTicket:id,incident_id,is_maintenance'])
            ->orderByDesc('started_at')
            ->get([
                'id', 'started_at', 'recovered_at', 'followup_status', 'management_classification', 'management_scope',
                'minedu_reason', 'is_grave_incident', 'is_requirement_case', 'root_cause_code', 'detection_source',
            ]);

        $now = now();
        $durations = [];
        $totalSeconds = 0;
        $recovered = 0;
        $active = 0;
        $categoryCounts = [
            'caidas_normales' => 0,
            'averias' => 0,
            'requerimientos' => 0,
            'mantenimientos' => 0,
            'enlace_parcial' => 0,
        ];
        $last30 = $incidents->filter(fn (Incident $i) => $i->started_at && $i->started_at->gte($now->copy()->subDays(30)));

        foreach ($incidents as $incident) {
            $seconds = OutageDuration::seconds($incident->started_at, $incident->recovered_at, $now) ?? 0;
            $totalSeconds += $seconds;
            if ($incident->recovered_at) {
                $recovered++;
                $durations[] = $seconds;
            } else {
                $active++;
            }
            $category = $this->resolveHistoryCategory($incident);
            $categoryCounts[$category] = ($categoryCounts[$category] ?? 0) + 1;
        }

        $avg = $durations !== [] ? (int) round(array_sum($durations) / count($durations)) : null;
        $max = $durations !== [] ? max($durations) : null;

        $last30Seconds = 0;
        foreach ($last30 as $incident) {
            $last30Seconds += OutageDuration::seconds($incident->started_at, $incident->recovered_at, $now) ?? 0;
        }

        $location = PrtgOperationalLocation::apiFields($assignment, $school);
        $ticketsTotal = \App\Models\ServiceTicket::query()->where('school_id', $school->id)->count();
        $ticketsOpen = \App\Models\ServiceTicket::query()
            ->where('school_id', $school->id)
            ->where('status', \App\Models\ServiceTicket::STATUS_OPEN)
            ->count();

        return [
            'school' => [
                'id' => $school->id,
                'local_educativo' => $school->local_educativo,
                'codigo_local' => $school->codigo_local,
                'codigo_modular' => $school->codigo_modular,
                'provincia' => $location['provincia'],
                'distrito' => $location['distrito'],
                'admin_provincia' => $location['admin_provincia'],
                'admin_distrito' => $location['admin_distrito'],
                'location_source' => $location['location_source'],
                'location_mismatch' => $location['location_mismatch'],
                'centro_poblado' => $school->centro_poblado,
                'ambito' => $school->ambito,
                'energy_type' => $school->energy_type,
            ],
            'network' => [
                'cid' => $assignment?->cid,
                'tecnologia_acceso' => $assignment?->tecnologia_acceso,
                'capacidad_mbps' => $assignment?->capacidad_mbps,
                'nodo_pop' => $assignment?->nodo_pop,
                'prtg_device_name' => $assignment?->prtg_device_name,
                'prtg_province' => $location['prtg_province'],
                'prtg_district' => $location['prtg_district'],
            ],
            'monitoring' => [
                'estado_actual' => $ping?->normalized_status?->value ?? MonitoringStatus::SinDatos->value,
                'estado_texto' => $ping?->status_text,
                'last_check' => $ping?->last_check?->toIso8601String(),
                'device_name' => $ping?->device_name ?? $assignment?->prtg_device_name,
            ],
            'statistics' => [
                'total_caidas' => $incidents->count(),
                'tickets_total' => $ticketsTotal,
                'tickets_abiertos' => $ticketsOpen,
                'recuperaciones' => $recovered,
                'caidas_activas' => $active,
                'ultima_caida' => optional($incidents->first())->started_at?->toIso8601String(),
                'ultima_recuperacion' => optional(
                    $incidents->first(fn (Incident $i) => $i->recovered_at !== null)
                )->recovered_at?->toIso8601String(),
                'tiempo_total_caido_segundos' => $totalSeconds,
                'tiempo_total_caido' => OutageDuration::human($totalSeconds),
                'duracion_promedio_segundos' => $avg,
                'duracion_promedio' => OutageDuration::human($avg),
                'mayor_caida_segundos' => $max,
                'mayor_caida' => OutageDuration::human($max),
                'por_categoria' => $categoryCounts,
                'ultimos_30_dias' => [
                    'caidas' => $last30->count(),
                    'duracion_total_segundos' => $last30Seconds,
                    'duracion_total' => OutageDuration::human($last30Seconds),
                    'promedio_segundos' => $last30->count() > 0
                        ? (int) round($last30Seconds / $last30->count())
                        : null,
                    'promedio' => $last30->count() > 0
                        ? OutageDuration::human((int) round($last30Seconds / $last30->count()))
                        : null,
                ],
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    public function schoolIncidents(School $school, array $filters): LengthAwarePaginator
    {
        $perPage = (int) ($filters['per_page'] ?? 10);
        $perPage = in_array($perPage, [10, 25, 50], true) ? $perPage : 10;

        $query = Incident::query()
            ->where('school_id', $school->id)
            ->select([
                'id', 'school_id', 'started_at', 'recovered_at', 'followup_status',
                'management_scope', 'recovery_review_status', 'cause', 'root_cause_code',
                'root_cause_group_code', 'detail_text', 'lista_llee_estado',
                'detection_source', 'minedu_reason', 'is_grave_incident', 'is_requirement_case',
            ])
            ->with([
                'serviceTicket:id,incident_id,school_id,ticket_code,status,kind,is_maintenance,opened_at,closed_at',
                'trackingRecords' => fn ($q) => $q
                    ->select([
                        'id', 'incident_id', 'status', 'report_ticket', 'ticket', 'case_code',
                        'opened_at', 'closed_at', 'closing_note',
                        'opened_by_user_id', 'closed_by_user_id', 'opened_by_legacy_name', 'closed_by_legacy_name',
                    ])
                    ->orderByDesc('id'),
                'trackingRecords.openedBy:id,name',
                'trackingRecords.closedBy:id,name',
                'trackingRecords.latestUpdate' => fn ($q) => $q->select([
                    'tracking_updates.id', 'tracking_updates.tracking_record_id', 'tracking_updates.event_type',
                    'tracking_updates.body', 'tracking_updates.created_by_user_id', 'tracking_updates.legacy_actor_name',
                    'tracking_updates.occurred_at', 'tracking_updates.created_at',
                ]),
                'trackingRecords.latestUpdate.createdBy:id,name',
            ])
            ->withCount(['managements', 'fieldDispatches'])
            ->orderByDesc('started_at')
            ->orderByDesc('id');

        if (! empty($filters['q']) || ! empty($filters['search'])) {
            $term = '%'.mb_strtolower(trim((string) ($filters['q'] ?? $filters['search']))).'%';
            $query->where(function ($q) use ($term) {
                $q->whereHas('serviceTicket', function ($t) use ($term) {
                    $t->whereRaw('LOWER(ticket_code) like ?', [$term]);
                })->orWhereRaw('LOWER(COALESCE(cause, \'\')) like ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(root_cause_code, \'\')) like ?', [$term]);
            });
        }

        if (! empty($filters['date_from'])) {
            $query->where('started_at', '>=', OperationalTime::dayStart((string) $filters['date_from']));
        }
        if (! empty($filters['date_to'])) {
            $query->where('started_at', '<=', OperationalTime::dayEnd((string) $filters['date_to']));
        }

        $status = strtoupper((string) ($filters['status'] ?? ''));
        if ($status === 'RECOVERED' || $status === 'RECUPERADOS') {
            $query->whereNotNull('recovered_at');
        } elseif ($status === 'ACTIVE' || $status === 'ACTIVOS') {
            $query->whereNull('recovered_at');
        }

        if (! empty($filters['classification'])) {
            $query->where('management_classification', $filters['classification']);
        }
        if (! empty($filters['scope'])) {
            $query->where('management_scope', $filters['scope']);
        }

        $category = strtolower(trim((string) ($filters['category'] ?? '')));
        if (in_array($category, ['caidas_normales', 'averias', 'requerimientos', 'mantenimientos', 'enlace_parcial'], true)) {
            $this->applyHistoryCategoryFilter($query, $category);
        }

        $orderedIds = Incident::query()
            ->where('school_id', $school->id)
            ->orderBy('started_at')
            ->orderBy('id')
            ->pluck('id')
            ->all();
        $totalForSchool = count($orderedIds);
        $rankById = array_flip($orderedIds);

        return $query->paginate($perPage)->through(function (Incident $incident) use ($totalForSchool, $rankById) {
            $seconds = OutageDuration::seconds($incident->started_at, $incident->recovered_at);
            $ordinal = isset($rankById[$incident->id]) ? ((int) $rankById[$incident->id] + 1) : null;
            /** @var TrackingRecord|null $tracking */
            $tracking = $incident->trackingRecords->first();
            $lastUpdate = $tracking?->latestUpdate;

            $ticket = $incident->serviceTicket;
            $historyCategory = $this->resolveHistoryCategory($incident);
            $mineduValue = $incident->minedu_reason instanceof MineduReason
                ? $incident->minedu_reason->value
                : (is_string($incident->minedu_reason) ? $incident->minedu_reason : null);

            return [
                'id' => $incident->id,
                'ticket_code' => $ticket?->ticket_code,
                'ticket_status' => $ticket?->status,
                'ticket_kind' => $ticket?->kind,
                'ticket_kind_label' => $ticket
                    ? ServiceTicket::kindLabel($ticket->kind)
                    : null,
                'is_maintenance' => (bool) ($ticket?->is_maintenance || ServiceTicket::isMaintenanceCause($incident->root_cause_code)),
                'is_grave_incident' => (bool) $incident->is_grave_incident,
                'is_requirement_case' => (bool) $incident->is_requirement_case,
                'minedu_reason' => $mineduValue,
                'category' => $historyCategory,
                'category_label' => match ($historyCategory) {
                    'averias' => 'Avería',
                    'requerimientos' => 'Requerimiento',
                    'mantenimientos' => 'Mantenimiento',
                    'enlace_parcial' => 'Enlace parcial',
                    default => 'Caída normal',
                },
                'root_cause_group_code' => $incident->root_cause_group_code,
                'root_cause_code' => $incident->root_cause_code,
                'detail_text' => $incident->detail_text,
                'lista_estado' => $incident->lista_llee_estado instanceof ListaLleeEstado
                    ? $incident->lista_llee_estado->value
                    : (is_string($incident->lista_llee_estado) ? $incident->lista_llee_estado : null),
                'detection_source' => $incident->detection_source,
                'display_code' => $ticket?->ticket_code ?: 'Sin ticket',
                'started_at' => $incident->started_at?->toIso8601String(),
                'recovered_at' => $incident->recovered_at?->toIso8601String(),
                'duration_seconds' => $seconds,
                'duration' => OutageDuration::human($seconds),
                'same_day' => OperationalTime::sameLocalDay($incident->started_at, $incident->recovered_at),
                'followup_status' => $incident->followup_status?->value,
                'followup_label' => $incident->followup_status?->label(),
                'management_scope' => $incident->management_scope?->value,
                'cause' => RootCauseLegend::display($incident->root_cause_code, $incident->cause),
                'case_status' => IncidentCaseStatus::resolve($incident, $tracking),
                'managements_count' => (int) $incident->managements_count,
                'field_dispatches_count' => (int) $incident->field_dispatches_count,
                'tracking' => $tracking ? [
                    'id' => $tracking->id,
                    'status' => $tracking->status?->value,
                    'status_label' => $tracking->status?->label(),
                    'ticket' => $tracking->report_ticket ?? $tracking->ticket,
                    'case_code' => $tracking->case_code,
                    'opened_at' => $tracking->opened_at?->toIso8601String(),
                    'opened_by_name' => $tracking->openedByDisplayName(),
                    'closed_at' => $tracking->closed_at?->toIso8601String(),
                    'closed_by_name' => $tracking->closedByDisplayName(),
                    'closing_note' => $tracking->closing_note,
                    'last_update' => $lastUpdate ? [
                        'at' => ($lastUpdate->occurred_at ?? $lastUpdate->created_at)?->toIso8601String(),
                        'actor' => $lastUpdate->actorDisplayName(),
                        'body' => Str::limit((string) $lastUpdate->body, 140),
                    ] : null,
                ] : null,
                'reincidencia' => [
                    'numero' => $ordinal,
                    'total' => $totalForSchool,
                    'label' => $ticket?->ticket_code
                        ? $ticket->ticket_code
                        : ($ordinal ? "Caída {$ordinal} de {$totalForSchool}" : null),
                ],
            ];
        });
    }

    /**
     * @return array{provincias: list<string>, distritos: list<string>, tecnologias: list<string>, classifications: list<array{value: string, label: string}>, scopes: list<array{value: string, label: string}>}
     */
    private function catalogFilters(?string $provincia): array
    {
        $key = 'history:catalog:'.md5(mb_strtoupper((string) $provincia));

        return Cache::remember($key, now()->addMinutes(10), fn () => $this->buildCatalogFilters($provincia));
    }

    /**
     * @return array<string, mixed>
     */
    private function buildCatalogFilters(?string $provincia): array
    {
        $schoolIds = Incident::query()->select('school_id')->distinct();

        $provincias = DB::table('network_assignments')
            ->whereIn('school_id', $schoolIds)
            ->where('is_active', true)
            ->whereNotNull('prtg_province')
            ->where('prtg_province', '!=', '')
            ->distinct()
            ->orderBy('prtg_province')
            ->pluck('prtg_province')
            ->values()
            ->all();

        $distritosQuery = DB::table('network_assignments')
            ->whereIn('school_id', $schoolIds)
            ->where('is_active', true)
            ->whereNotNull('prtg_district')
            ->where('prtg_district', '!=', '');
        if ($provincia) {
            $distritosQuery->whereRaw('upper(prtg_province) = ?', [mb_strtoupper($provincia)]);
        }
        $distritos = $distritosQuery->distinct()->orderBy('prtg_district')->pluck('prtg_district')->values()->all();

        $tecnologias = DB::table('network_assignments')
            ->whereIn('school_id', $schoolIds)
            ->where('is_active', true)
            ->whereNotNull('tecnologia_acceso')
            ->where('tecnologia_acceso', '!=', '')
            ->distinct()
            ->orderBy('tecnologia_acceso')
            ->pluck('tecnologia_acceso')
            ->values()
            ->all();

        return [
            'provincias' => $provincias,
            'distritos' => $distritos,
            'tecnologias' => $tecnologias,
            'classifications' => collect(ManagementClassification::cases())
                ->map(fn (ManagementClassification $c) => ['value' => $c->value, 'label' => $c->label()])
                ->values()
                ->all(),
            'scopes' => collect(ManagementScope::cases())
                ->map(fn (ManagementScope $s) => ['value' => $s->value, 'label' => $s->label()])
                ->values()
                ->all(),
        ];
    }

    /**
     * Reclasifica / corrige un caso en el historial (solo ADMIN vía API).
     * Categoría, causa raíz y detalle de gestión.
     *
     * @param  array{category: string, root_cause_group_code?: ?string, root_cause_code?: ?string, detail?: ?string, lista_estado?: ?string}  $payload
     * @return array<string, mixed>
     */
    public function reclassifyCategory(Incident $incident, array $payload, int $userId): array
    {
        $category = (string) ($payload['category'] ?? '');
        $allowed = ['caidas_normales', 'averias', 'requerimientos', 'mantenimientos', 'enlace_parcial'];
        if (! in_array($category, $allowed, true)) {
            throw new InvalidArgumentException('Categoría de historial inválida.');
        }

        $incident->loadMissing('serviceTicket');
        $beforeCategory = $this->resolveHistoryCategory($incident);
        $beforeDetail = (string) ($incident->detail_text ?? '');
        $beforeCause = (string) ($incident->root_cause_code ?? '');
        $beforeLista = $incident->lista_llee_estado instanceof ListaLleeEstado
            ? $incident->lista_llee_estado->value
            : (is_string($incident->lista_llee_estado) ? $incident->lista_llee_estado : '');

        $groupIn = array_key_exists('root_cause_group_code', $payload)
            ? trim((string) ($payload['root_cause_group_code'] ?? ''))
            : null;
        $codeIn = array_key_exists('root_cause_code', $payload)
            ? trim((string) ($payload['root_cause_code'] ?? ''))
            : null;
        $detailProvided = array_key_exists('detail', $payload);
        $detailIn = $detailProvided ? trim((string) ($payload['detail'] ?? '')) : null;

        $rootRow = null;
        if ($groupIn !== null || $codeIn !== null) {
            if (($groupIn ?? '') === '' && ($codeIn ?? '') === '') {
                $rootRow = false; // clear
            } elseif (($groupIn ?? '') === '' || ($codeIn ?? '') === '') {
                throw new InvalidArgumentException('Completa grupo y causa raíz, o déjalos vacíos.');
            } else {
                $rootRow = RootCauseLegend::requirePair((string) $groupIn, (string) $codeIn);
            }
        }

        $listaProvided = array_key_exists('lista_estado', $payload);
        $nextLista = null;
        if ($listaProvided) {
            $listaIn = trim((string) ($payload['lista_estado'] ?? ''));
            if ($listaIn !== '') {
                $nextLista = ListaLleeEstado::tryFrom($listaIn);
                if ($nextLista === null) {
                    throw new InvalidArgumentException('Estado de lista inválido.');
                }
            }
        }
        $categoryChanged = $beforeCategory !== $category;
        $causeChanged = $rootRow !== null;
        $detailChanged = $detailProvided && $detailIn !== $beforeDetail;
        $listaChanged = $listaProvided && (($nextLista?->value ?? '') !== $beforeLista);

        if (! $categoryChanged && ! $causeChanged && ! $detailChanged && ! $listaChanged) {
            return [
                'incident_id' => $incident->id,
                'category' => $category,
                'category_label' => $this->categoryLabel($category),
                'unchanged' => true,
            ];
        }

        DB::transaction(function () use (
            $incident,
            $category,
            $userId,
            $beforeCategory,
            $beforeDetail,
            $beforeCause,
            $categoryChanged,
            $causeChanged,
            $detailChanged,
            $listaChanged,
            $nextLista,
            $beforeLista,
            $rootRow,
            $detailIn,
            $detailProvided,
        ): void {
            $ticket = $incident->serviceTicket;
            $now = now();
            $isClosed = $incident->followup_status === FollowupStatus::Cerrado
                || ($ticket !== null && $ticket->status === ServiceTicket::STATUS_CLOSED);

            $fill = $categoryChanged ? match ($category) {
                'averias' => [
                    'is_grave_incident' => true,
                    'grave_opened_at' => $incident->grave_opened_at ?? $now,
                    'grave_opened_by_user_id' => $incident->grave_opened_by_user_id ?? ($userId > 0 ? $userId : null),
                    'grave_closed_at' => $isClosed ? ($incident->grave_closed_at ?? $now) : null,
                    'is_requirement_case' => false,
                    'requirement_opened_at' => null,
                    'requirement_opened_by_user_id' => null,
                    'requirement_closed_at' => null,
                    'minedu_reason' => $incident->minedu_reason instanceof MineduReason
                        && in_array($incident->minedu_reason, [MineduReason::Queja, MineduReason::CaidaEnlace], true)
                        ? $incident->minedu_reason
                        : MineduReason::CaidaEnlace,
                    'detection_source' => $incident->detection_source === Incident::DETECTION_MANUAL_PARTIAL
                        || $incident->detection_source === Incident::DETECTION_PREVENTIVE
                        || $incident->detection_source === Incident::DETECTION_MAINTENANCE
                        ? 'MANUAL'
                        : $incident->detection_source,
                ],
                'requerimientos' => [
                    'is_grave_incident' => false,
                    'grave_opened_at' => null,
                    'grave_opened_by_user_id' => null,
                    'grave_closed_at' => null,
                    'is_requirement_case' => true,
                    'requirement_opened_at' => $incident->requirement_opened_at ?? $now,
                    'requirement_opened_by_user_id' => $incident->requirement_opened_by_user_id ?? ($userId > 0 ? $userId : null),
                    'requirement_closed_at' => $isClosed ? ($incident->requirement_closed_at ?? $now) : null,
                    'minedu_reason' => MineduReason::Requerimiento,
                    'detection_source' => $incident->detection_source === Incident::DETECTION_MANUAL_PARTIAL
                        || $incident->detection_source === Incident::DETECTION_PREVENTIVE
                        || $incident->detection_source === Incident::DETECTION_MAINTENANCE
                        ? 'MANUAL'
                        : $incident->detection_source,
                ],
                'mantenimientos' => [
                    'is_grave_incident' => false,
                    'grave_opened_at' => null,
                    'grave_opened_by_user_id' => null,
                    'grave_closed_at' => null,
                    'is_requirement_case' => false,
                    'requirement_opened_at' => null,
                    'requirement_opened_by_user_id' => null,
                    'requirement_closed_at' => null,
                    'minedu_reason' => null,
                    'detection_source' => $incident->detection_source === Incident::DETECTION_PREVENTIVE
                        || $incident->detection_source === Incident::DETECTION_MAINTENANCE
                        ? $incident->detection_source
                        : Incident::DETECTION_MAINTENANCE,
                ],
                'enlace_parcial' => [
                    'is_grave_incident' => false,
                    'grave_opened_at' => null,
                    'grave_opened_by_user_id' => null,
                    'grave_closed_at' => null,
                    'is_requirement_case' => false,
                    'requirement_opened_at' => null,
                    'requirement_opened_by_user_id' => null,
                    'requirement_closed_at' => null,
                    'minedu_reason' => null,
                    'detection_source' => Incident::DETECTION_MANUAL_PARTIAL,
                ],
                default => [ // caidas_normales
                    'is_grave_incident' => false,
                    'grave_opened_at' => null,
                    'grave_opened_by_user_id' => null,
                    'grave_closed_at' => null,
                    'is_requirement_case' => false,
                    'requirement_opened_at' => null,
                    'requirement_opened_by_user_id' => null,
                    'requirement_closed_at' => null,
                    'minedu_reason' => null,
                    'detection_source' => in_array($incident->detection_source, [
                        Incident::DETECTION_MANUAL_PARTIAL,
                        Incident::DETECTION_PREVENTIVE,
                        Incident::DETECTION_MAINTENANCE,
                    ], true)
                        ? 'MANUAL'
                        : $incident->detection_source,
                ],
            } : [];

            if ($rootRow === false) {
                $fill['root_cause_group_code'] = null;
                $fill['root_cause_code'] = null;
                $fill['cause'] = null;
            } elseif (is_array($rootRow)) {
                $fill['root_cause_group_code'] = $rootRow['group_code'];
                $fill['root_cause_code'] = $rootRow['code'];
                $fill['cause'] = $rootRow['cause'];
            }

            if ($detailProvided) {
                $fill['detail_text'] = $detailIn !== '' ? $detailIn : null;
            }

            if ($listaChanged) {
                $fill['lista_llee_estado'] = $nextLista;
            }

            if ($fill !== []) {
                $incident->forceFill($fill)->save();
            }

            if ($listaChanged) {
                ListaLleeDayRow::query()
                    ->where('incident_id', $incident->id)
                    ->update(['lista_estado' => $nextLista?->value]);
            }

            if ($ticket !== null) {
                if ($categoryChanged) {
                    $ticket->is_maintenance = $category === 'mantenimientos';
                    if ($category === 'caidas_normales' || $category === 'enlace_parcial') {
                        $ticket->minedu = null;
                    } elseif ($category === 'averias') {
                        $ticket->minedu = 'Caída de enlace';
                    } elseif ($category === 'requerimientos') {
                        $ticket->minedu = 'Requerimiento';
                    } elseif ($category === 'mantenimientos') {
                        $ticket->minedu = null;
                    }
                }
                if (is_array($rootRow)) {
                    $ticket->cause_code = $rootRow['code'];
                    $ticket->cause = $rootRow['cause'];
                    $ticket->segment = $rootRow['segment'] ?? $ticket->segment;
                    $ticket->attention = $rootRow['attention'] ?? $ticket->attention;
                } elseif ($rootRow === false) {
                    $ticket->cause_code = null;
                    $ticket->cause = null;
                }
                if ($detailProvided) {
                    $ticket->detail = $detailIn !== '' ? $detailIn : null;
                }
                $ticket->save();
            }

            if ($detailProvided) {
                $mgmtQuery = IncidentManagement::query()->where('incident_id', $incident->id);
                if ($beforeDetail !== '') {
                    $mgmtQuery->where('detail', $beforeDetail);
                } else {
                    $mgmtQuery->where(function ($q) {
                        $q->whereNull('detail')->orWhere('detail', '');
                    });
                }
                $mgmtQuery->update(['detail' => $detailIn !== '' ? $detailIn : null]);
            }

            $notes = [];
            if ($categoryChanged) {
                $notes[] = sprintf(
                    'categoría %s → %s',
                    $this->categoryLabel($beforeCategory),
                    $this->categoryLabel($category)
                );
            }
            if ($causeChanged) {
                $afterCause = is_array($rootRow) ? (string) $rootRow['code'] : '—';
                $notes[] = sprintf('causa %s → %s', $beforeCause !== '' ? $beforeCause : '—', $afterCause);
            }
            if ($detailChanged) {
                $notes[] = 'detalle de gestión actualizado';
            }
            if ($listaChanged) {
                $notes[] = sprintf(
                    'estado de lista %s → %s',
                    $beforeLista !== '' ? $beforeLista : '—',
                    $nextLista?->value ?? '—'
                );
            }

            IncidentUpdate::query()->create([
                'incident_id' => $incident->id,
                'type' => 'SYSTEM',
                'status_before' => $incident->followup_status?->value,
                'status_after' => $incident->followup_status?->value,
                'observation' => 'Admin corrigió historial: '.implode('; ', $notes).'.',
                'user_id' => $userId > 0 ? $userId : null,
                'created_at' => $now,
            ]);

            app(AuditLogger::class)->record(
                $incident,
                'HISTORY_CASE_CORRECTED',
                [
                    'category' => $beforeCategory,
                    'root_cause_code' => $beforeCause !== '' ? $beforeCause : null,
                    'detail_text' => $beforeDetail !== '' ? $beforeDetail : null,
                    'lista_estado' => $beforeLista !== '' ? $beforeLista : null,
                ],
                [
                    'category' => $category,
                    'root_cause_code' => is_array($rootRow) ? $rootRow['code'] : ($rootRow === false ? null : $incident->root_cause_code),
                    'detail_text' => $detailProvided ? ($detailIn !== '' ? $detailIn : null) : $incident->detail_text,
                    'lista_estado' => $listaChanged ? $nextLista?->value : ($beforeLista !== '' ? $beforeLista : null),
                ],
                AuditModule::Incidents,
                AuditSource::Api,
                $userId > 0 ? $userId : null,
            );
        });

        $fresh = $incident->fresh(['serviceTicket']) ?? $incident;
        $resolved = $this->resolveHistoryCategory($fresh);

        return [
            'incident_id' => $fresh->id,
            'category' => $resolved,
            'category_label' => $this->categoryLabel($resolved),
            'root_cause_group_code' => $fresh->root_cause_group_code,
            'root_cause_code' => $fresh->root_cause_code,
            'detail_text' => $fresh->detail_text,
            'lista_estado' => $fresh->lista_llee_estado instanceof ListaLleeEstado
                ? $fresh->lista_llee_estado->value
                : (is_string($fresh->lista_llee_estado) ? $fresh->lista_llee_estado : null),
            'unchanged' => false,
        ];
    }

    private function categoryLabel(string $category): string
    {
        return match ($category) {
            'averias' => 'Avería',
            'requerimientos' => 'Requerimiento',
            'mantenimientos' => 'Mantenimiento',
            'enlace_parcial' => 'Enlace parcial',
            default => 'Caída normal',
        };
    }

    /**
     * Categoría exclusiva del historial por colegio.
     * Prioridad: mantenimiento > enlace parcial > requerimiento > avería > caída normal.
     */
    private function resolveHistoryCategory(Incident $incident): string
    {
        $ticket = $incident->relationLoaded('serviceTicket') ? $incident->serviceTicket : null;
        $isMaintenance = (bool) ($ticket?->is_maintenance)
            || ServiceTicket::isMaintenanceCause($incident->root_cause_code)
            || $incident->detection_source === Incident::DETECTION_PREVENTIVE;

        if ($isMaintenance) {
            return 'mantenimientos';
        }

        if ($incident->detection_source === Incident::DETECTION_MANUAL_PARTIAL || $incident->isManualPartial()) {
            return 'enlace_parcial';
        }

        $minedu = $incident->minedu_reason instanceof MineduReason
            ? $incident->minedu_reason->value
            : (is_string($incident->minedu_reason) ? strtoupper($incident->minedu_reason) : null);

        if ((bool) $incident->is_requirement_case || $minedu === MineduReason::Requerimiento->value) {
            return 'requerimientos';
        }

        if (
            (bool) $incident->is_grave_incident
            || $minedu === MineduReason::Queja->value
            || $minedu === MineduReason::CaidaEnlace->value
        ) {
            return 'averias';
        }

        return 'caidas_normales';
    }

    private function applyHistoryCategoryFilter(Builder $query, string $category): void
    {
        $maintenanceRoot = ServiceTicket::MAINTENANCE_ROOT_CAUSE;

        // Evitar whereNot(A OR col_nullable): en SQL, NOT (false OR NULL) = NULL y oculta filas.
        $whereMaintenance = function (Builder $q) use ($maintenanceRoot): void {
            $q->where(function (Builder $inner) use ($maintenanceRoot): void {
                $inner->whereHas('serviceTicket', fn (Builder $t) => $t->where('is_maintenance', true))
                    ->orWhereRaw('UPPER(TRIM(COALESCE(root_cause_code, \'\'))) = ?', [$maintenanceRoot])
                    ->orWhere('detection_source', Incident::DETECTION_PREVENTIVE);
            });
        };

        $whereNotMaintenance = function (Builder $q) use ($maintenanceRoot): void {
            $q->whereDoesntHave('serviceTicket', fn (Builder $t) => $t->where('is_maintenance', true))
                ->whereRaw('UPPER(TRIM(COALESCE(root_cause_code, \'\'))) <> ?', [$maintenanceRoot])
                ->where(function (Builder $inner): void {
                    $inner->whereNull('detection_source')
                        ->orWhere('detection_source', '!=', Incident::DETECTION_PREVENTIVE);
                });
        };

        $whereEnlaceParcial = function (Builder $q): void {
            $q->where('detection_source', Incident::DETECTION_MANUAL_PARTIAL);
        };

        $whereNotEnlaceParcial = function (Builder $q): void {
            $q->where(function (Builder $inner): void {
                $inner->whereNull('detection_source')
                    ->orWhere('detection_source', '!=', Incident::DETECTION_MANUAL_PARTIAL);
            });
        };

        $whereRequirement = function (Builder $q): void {
            $q->where(function (Builder $inner): void {
                $inner->where('is_requirement_case', true)
                    ->orWhere('minedu_reason', MineduReason::Requerimiento->value);
            });
        };

        $whereNotRequirement = function (Builder $q): void {
            $q->where(function (Builder $inner): void {
                $inner->where('is_requirement_case', false)->orWhereNull('is_requirement_case');
            })->where(function (Builder $inner): void {
                $inner->whereNull('minedu_reason')
                    ->orWhere('minedu_reason', '!=', MineduReason::Requerimiento->value);
            });
        };

        $whereAveria = function (Builder $q): void {
            $q->where(function (Builder $inner): void {
                $inner->where('is_grave_incident', true)
                    ->orWhereIn('minedu_reason', [
                        MineduReason::Queja->value,
                        MineduReason::CaidaEnlace->value,
                    ]);
            });
        };

        $whereNotAveria = function (Builder $q): void {
            $q->where(function (Builder $inner): void {
                $inner->where('is_grave_incident', false)->orWhereNull('is_grave_incident');
            })->where(function (Builder $inner): void {
                $inner->whereNull('minedu_reason')
                    ->orWhereNotIn('minedu_reason', [
                        MineduReason::Queja->value,
                        MineduReason::CaidaEnlace->value,
                    ]);
            });
        };

        match ($category) {
            'mantenimientos' => $query->where($whereMaintenance),
            'enlace_parcial' => $query
                ->where($whereEnlaceParcial)
                ->where($whereNotMaintenance),
            'requerimientos' => $query
                ->where($whereRequirement)
                ->where($whereNotMaintenance)
                ->where($whereNotEnlaceParcial),
            'averias' => $query
                ->where($whereAveria)
                ->where($whereNotMaintenance)
                ->where($whereNotEnlaceParcial)
                ->where($whereNotRequirement),
            default => $query
                ->where($whereNotMaintenance)
                ->where($whereNotEnlaceParcial)
                ->where($whereNotRequirement)
                ->where($whereNotAveria),
        };
    }
}
