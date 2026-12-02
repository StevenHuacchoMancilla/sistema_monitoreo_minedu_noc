<?php

namespace App\Domain\Notifications\Services;

use App\Domain\Incidents\Services\SlaClockService;
use App\Domain\Incidents\Support\OutageDuration;
use App\Enums\FieldDispatchStatus;
use App\Enums\FollowupStatus;
use App\Enums\MonitoringStatus;
use App\Enums\RecoveryReviewStatus;
use App\Models\FieldDispatch;
use App\Models\Incident;
use App\Models\NetworkAssignment;
use App\Models\School;
use App\Support\OperationalTime;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class OperationalAlertService
{
    public function __construct(private readonly SlaClockService $sla) {}

    /**
     * Caídas y restablecimientos recientes en un solo payload (aviso flotante).
     *
     * @return array{
     *   outages: list<array<string, mixed>>,
     *   restorations: list<array<string, mixed>>,
     *   meta: array{window_minutes: int, outages: int, outages_recent: int, restorations: int, restorations_recent: int}
     * }
     */
    public function liveEvents(int $minutes = 60, int $limit = 40): array
    {
        $outages = $this->recentOutages($minutes, $limit);
        $restorations = $this->recentRestorations($minutes, $limit);

        return [
            'outages' => $outages['data'],
            'restorations' => $restorations['data'],
            'meta' => [
                'window_minutes' => $minutes,
                'outages' => $outages['meta']['total'],
                'outages_recent' => $outages['meta']['recent'],
                'restorations' => $restorations['meta']['total'],
                'restorations_recent' => $restorations['meta']['recent'],
            ],
        ];
    }

    /**
     * Caídas abiertas que empezaron en la ventana (aviso + etiqueta reciente).
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, recent: int, window_minutes: int}}
     */
    public function recentOutages(int $minutes = 60, int $limit = 40): array
    {
        $minutes = max(5, min($minutes, 24 * 60));
        $limit = max(1, min($limit, 80));
        $since = now()->subMinutes($minutes);
        $recentCutoff = now()->subMinutes(30);

        // Solo Ping CAÍDO (rojo). El parcial/amarillo no dispara “se cayó”.
        $incidents = Incident::query()
            ->active()
            ->falls()
            ->whereHas(
                'sensor',
                fn ($sensor) => $sensor->where('normalized_status', MonitoringStatus::Caido->value)
            )
            ->where(function ($q) use ($since) {
                $q->where('started_at', '>=', $since)
                    ->orWhere('prtg_down_started_at', '>=', $since)
                    ->orWhere(function ($q2) use ($since) {
                        $q2->where('escalated_from_partial', true)
                            ->where('updated_at', '>=', $since);
                    });
            })
            ->with([
                'school:id,local_educativo,codigo_local,provincia,distrito,current_sequence',
                'networkAssignment:id,cid,tecnologia_acceso,nodo_pop',
                'sensor:id,normalized_status,status_text,last_check',
            ])
            ->orderByDesc('prtg_down_started_at')
            ->orderByDesc('started_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->get();

        $rows = $incidents->map(function (Incident $incident) use ($recentCutoff) {
            $downAt = $incident->prtg_down_started_at ?? $incident->started_at;
            $seconds = OutageDuration::seconds($downAt, null);
            // Solo por hora real de la caída actual (< 10 min). last_check engaña.
            $isRecent = $downAt !== null && $downAt->greaterThanOrEqualTo($recentCutoff);

            return [
                'id' => 'down-'.$incident->id,
                'kind' => 'outage',
                'incident_id' => $incident->id,
                'school_id' => $incident->school_id,
                'cid' => $incident->networkAssignment?->cid,
                'tss' => $incident->school?->current_sequence,
                'local_educativo' => $incident->school?->local_educativo,
                'codigo_local' => $incident->school?->codigo_local,
                'provincia' => $incident->school?->provincia,
                'distrito' => $incident->school?->distrito,
                'tecnologia' => $incident->networkAssignment?->tecnologia_acceso,
                'nodo_pop' => $incident->networkAssignment?->nodo_pop,
                'started_at' => $downAt?->toIso8601String(),
                'recovered_at' => null,
                'duration_seconds' => $seconds,
                'duration' => OutageDuration::human($seconds),
                'is_recent' => $isRecent,
                'estado_prtg' => MonitoringStatus::Caido->value,
                'followup_status' => $incident->followup_status?->value,
                'followup_label' => $incident->followup_status?->label(),
                'href' => '/history/incidents/'.$incident->id,
            ];
        })->values();

        return [
            'data' => $rows->all(),
            'meta' => [
                'total' => $rows->count(),
                'recent' => $rows->where('is_recent', true)->count(),
                'window_minutes' => $minutes,
            ],
        ];
    }

    /**
     * Restablecimientos recientes (PRTG UP). Apartado distinto a las notificaciones de revisión.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, recent: int, window_minutes: int}}
     */
    public function recentRestorations(int $minutes = 60, int $limit = 40): array
    {
        $minutes = max(5, min($minutes, 24 * 60));
        $limit = max(1, min($limit, 80));
        $since = now()->subMinutes($minutes);
        $recentCutoff = now()->subMinutes(30);

        $incidents = Incident::query()
            ->with([
                'school:id,local_educativo,codigo_local,provincia,distrito,current_sequence',
                'networkAssignment:id,cid,tecnologia_acceso,nodo_pop',
            ])
            ->whereNotNull('recovered_at')
            ->where('recovered_at', '>=', $since)
            ->where(function ($q) {
                $q->whereNull('detection_source')
                    ->orWhereNotIn('detection_source', [
                        Incident::DETECTION_PREVENTIVE,
                        Incident::DETECTION_HISTORICAL,
                    ]);
            })
            ->orderByDesc('recovered_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->get();

        $rows = $incidents->map(function (Incident $incident) use ($recentCutoff) {
            $seconds = OutageDuration::seconds($incident->started_at, $incident->recovered_at);
            $recoveredAt = $incident->recovered_at;
            $isRecent = $recoveredAt !== null && $recoveredAt->greaterThanOrEqualTo($recentCutoff);

            return [
                'id' => 'restored-'.$incident->id,
                'kind' => 'restoration',
                'incident_id' => $incident->id,
                'school_id' => $incident->school_id,
                'cid' => $incident->networkAssignment?->cid,
                'tss' => $incident->school?->current_sequence,
                'local_educativo' => $incident->school?->local_educativo,
                'codigo_local' => $incident->school?->codigo_local,
                'provincia' => $incident->school?->provincia,
                'distrito' => $incident->school?->distrito,
                'tecnologia' => $incident->networkAssignment?->tecnologia_acceso,
                'nodo_pop' => $incident->networkAssignment?->nodo_pop,
                'started_at' => $incident->started_at?->toIso8601String(),
                'recovered_at' => $recoveredAt?->toIso8601String(),
                'duration_seconds' => $seconds,
                'duration' => OutageDuration::human($seconds),
                'same_day' => OperationalTime::sameLocalDay($incident->started_at, $recoveredAt),
                'is_recent' => $isRecent,
                'followup_status' => $incident->followup_status?->value,
                'followup_label' => $incident->followup_status?->label(),
                'pendiente_cierre' => $incident->followup_status === FollowupStatus::PendienteCierre,
                'href' => '/history/incidents/'.$incident->id,
            ];
        })->values();

        return [
            'data' => $rows->all(),
            'meta' => [
                'total' => $rows->count(),
                'recent' => $rows->where('is_recent', true)->count(),
                'window_minutes' => $minutes,
            ],
        ];
    }

    /**
     * Alertas operativas: solo recuperados que estaban en gestión y siguen en Pendiente de cierre.
     *
     * @return array{data: list<array<string, mixed>>, meta: array<string, int>}
     */
    public function recoveryAlerts(int $limit = 25): array
    {
        $limit = max(1, min($limit, 50));

        $incidents = Incident::query()
            ->with([
                'school:id,local_educativo,codigo_local,provincia,distrito',
                'networkAssignment:id,cid',
                'fieldDispatches' => fn ($q) => $q->orderByDesc('id')->limit(5),
                'activeTracking' => fn ($q) => $q->select(['id', 'incident_id', 'status'])->limit(1),
            ])
            ->whereNotNull('recovered_at')
            ->where('recovered_while_managing', true)
            ->where('followup_status', FollowupStatus::PendienteCierre)
            ->where(function ($q) {
                $q->whereNull('recovery_review_status')
                    ->orWhere('recovery_review_status', RecoveryReviewStatus::PendingReview->value);
            })
            ->orderByDesc('recovered_at')
            ->limit($limit)
            ->get();

        $rows = $incidents->map(fn (Incident $incident) => $this->mapAlert($incident))->values();

        $withDispatch = $rows->where('type', 'RECOVERY_WITH_DISPATCH')->count();

        return [
            'data' => $rows->all(),
            'meta' => [
                'total' => $rows->count(),
                'with_dispatch' => $withDispatch,
                'pending_review' => $rows->count(),
            ],
        ];
    }

    /**
     * Avisos de cupo mensual. Urbano (6 h): 2 h, 4 h y 6 h. Rural (36 h): cada 6 h.
     * Una tarjeta por colegio que ya cruzó un aviso. El texto lista cada ticket y el total del mes.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int}}
     */
    public function slaAlerts(): array
    {
        $month = OperationalTime::now()->format('Y-m');

        /** @var array{data: list<array<string, mixed>>, meta: array{total: int}} $payload */
        $payload = Cache::remember('noc.sla-alerts.'.$month, 45, function () use ($month) {
            $from = OperationalTime::dayStart($month.'-01');
            $lastDay = Carbon::parse($month.'-01', OperationalTime::tz())->endOfMonth()->toDateString();
            $to = OperationalTime::dayEnd($lastDay);

            $schoolIds = Incident::query()
                ->falls()
                ->whereNotNull('school_id')
                ->whereNotNull('started_at')
                ->where('started_at', '<=', $to)
                ->where(function ($q) use ($from) {
                    $q->whereNull('recovered_at')->orWhere('recovered_at', '>=', $from);
                })
                ->distinct()
                ->pluck('school_id');

            $schools = School::query()
                ->whereIn('id', $schoolIds)
                ->get(['id', 'local_educativo', 'codigo_local', 'provincia'])
                ->keyBy('id');
            $cids = NetworkAssignment::query()
                ->whereIn('school_id', $schoolIds)
                ->orderByDesc('id')
                ->get(['school_id', 'cid'])
                ->unique('school_id')
                ->pluck('cid', 'school_id');

            $rows = [];
            foreach ($schoolIds as $schoolId) {
                $breakdown = $this->sla->monthlyBreakdown((int) $schoolId, $month);
                $used = (int) $breakdown['used_seconds'];
                $cap = (int) $breakdown['cap_seconds'];
                if ($cap <= 0 || $used <= 0) {
                    continue;
                }
                $steps = $cap <= 6 * 3600 ? [2, 4, 6] : [6, 12, 18, 24, 30, 36];
                $level = 0;
                foreach ($steps as $hours) {
                    if ($used >= $hours * 3600) {
                        $level = $hours;
                    }
                }
                if ($level === 0) {
                    continue;
                }

                $school = $schools->get((int) $schoolId);
                $tickets = [];
                foreach ($breakdown['incidents'] as $incident) {
                    if ((int) ($incident['sla_seconds'] ?? 0) <= 0) {
                        continue;
                    }
                    $tickets[] = [
                        'incident_id' => (int) $incident['incident_id'],
                        'ticket' => $incident['ticket'] ?? null,
                        'sla_label' => (string) ($incident['sla_label'] ?? ''),
                        'active' => (bool) ($incident['active'] ?? false),
                    ];
                }

                $usedLabel = $this->slaHours($used);
                $capLabel = $this->slaHours($cap);
                $remaining = $cap - $used;
                $over = max(0, $used - $cap);
                $local = $school?->local_educativo;
                $cid = $cids->get((int) $schoolId);
                $top = $tickets[0] ?? null;

                $exhausted = $used >= $cap;
                $half = $used >= intdiv($cap, 2);
                if ($exhausted) {
                    $title = 'SLA del mes agotado';
                    $severity = 'danger';
                } else {
                    $title = 'SLA del mes: aviso de '.$level.' h';
                    if ($half) {
                        $title .= ' · pasó la mitad';
                    }
                    $severity = 'warning';
                }

                $ticketText = $tickets === []
                    ? 'Sin tickets con horas dentro de 08:00–16:00.'
                    : implode(' · ', array_map(
                        fn (array $t) => ($t['ticket'] ?: 'Inc #'.$t['incident_id']).' '.$t['sla_label'],
                        $tickets
                    ));
                $body = trim(sprintf(
                    '%s lleva %s de %s. Aviso de %d h. %s',
                    $local ?: 'El colegio',
                    $usedLabel,
                    $capLabel,
                    $level,
                    $over > 0 ? 'Se pasó por '.$this->slaHours($over).'.' : 'Restan '.$this->slaHours(max(0, $remaining)).'.'
                ));
                $body .= ' Tickets: '.$ticketText;

                $rows[] = [
                    'id' => 'sla-'.$schoolId.'-'.$month.'-'.$level,
                    'type' => 'SLA_MONTH',
                    'severity' => $severity,
                    'title' => $title,
                    'body' => $body,
                    'incident_id' => (int) ($top['incident_id'] ?? 0),
                    'school_id' => (int) $schoolId,
                    'cid' => $cid,
                    'local_educativo' => $local,
                    'codigo_local' => $school?->codigo_local,
                    'provincia' => $school?->provincia,
                    'recovered_at' => null,
                    'active_field_dispatch' => false,
                    'field_dispatch_status' => null,
                    'href' => '/history/schools/'.$schoolId,
                    'case_href' => '/history/schools/'.$schoolId,
                    'used_seconds' => $used,
                    'cap_seconds' => $cap,
                    'used_label' => $usedLabel,
                    'cap_label' => $capLabel,
                    'remaining_label' => $this->slaHours(max(0, $remaining)),
                    'over_label' => $over > 0 ? $this->slaHours($over) : null,
                    'level_hours' => $level,
                    'exceeded' => $exhausted,
                    'half' => $half,
                    'tickets' => $tickets,
                    '_sort' => $used,
                ];
            }

            usort($rows, function (array $a, array $b) {
                if ($a['exceeded'] !== $b['exceeded']) {
                    return $a['exceeded'] ? -1 : 1;
                }

                return $b['_sort'] <=> $a['_sort'];
            });
            $rows = array_slice($rows, 0, 40);
            foreach ($rows as &$row) {
                unset($row['_sort']);
            }
            unset($row);

            return [
                'data' => array_values($rows),
                'meta' => ['total' => count($rows)],
            ];
        });

        return $payload;
    }

    private function slaHours(int $seconds): string
    {
        $seconds = max(0, $seconds);
        $h = intdiv($seconds, 3600);
        $m = intdiv($seconds % 3600, 60);

        return sprintf('%d h %02d min', $h, $m);
    }

    /**
     * @return array<string, mixed>
     */
    private function mapAlert(Incident $incident): array
    {
        /** @var Collection<int, FieldDispatch> $dispatches */
        $dispatches = $incident->relationLoaded('fieldDispatches')
            ? $incident->fieldDispatches
            : collect();

        $active = $dispatches->first(function (FieldDispatch $d) {
            $status = $d->status instanceof FieldDispatchStatus
                ? $d->status
                : FieldDispatchStatus::tryFrom((string) $d->status);

            return $status?->isActive() ?? false;
        });

        $hasActiveDispatch = $active !== null;
        $type = $hasActiveDispatch ? 'RECOVERY_WITH_DISPATCH' : 'RECOVERY_PENDING_REVIEW';
        $severity = $hasActiveDispatch ? 'danger' : 'warning';
        $cid = $incident->networkAssignment?->cid;
        $local = $incident->school?->local_educativo;

        $title = 'Pendiente de cierre';

        $bodyParts = array_values(array_filter([
            $cid ? 'CID '.$cid : null,
            $local,
            'Se recuperó estando en gestión. Revisa el seguimiento o confirma el cierre.',
        ]));

        $trackingId = $incident->activeTracking->first()?->id
            ?? $incident->trackingRecords()->notClosed()->orderByDesc('id')->value('id');

        return [
            'id' => 'recovery-'.$incident->id,
            'type' => $type,
            'severity' => $severity,
            'title' => $title,
            'body' => implode(' · ', $bodyParts),
            'incident_id' => $incident->id,
            'school_id' => $incident->school_id,
            'cid' => $cid,
            'local_educativo' => $local,
            'codigo_local' => $incident->school?->codigo_local,
            'provincia' => $incident->school?->provincia,
            'recovered_at' => $incident->recovered_at?->toIso8601String(),
            'active_field_dispatch' => $hasActiveDispatch,
            'field_dispatch_status' => $active?->status instanceof FieldDispatchStatus
                ? $active->status->value
                : ($active?->status),
            'tracking_id' => $trackingId ? (int) $trackingId : null,
            'management_classification' => $incident->management_classification?->value,
            'management_classification_label' => $incident->management_classification?->label(),
            'followup_status' => $incident->followup_status?->value,
            'href' => '/incidents/pendiente-cierre',
            'case_href' => '/history/incidents/'.$incident->id,
        ];
    }
}
