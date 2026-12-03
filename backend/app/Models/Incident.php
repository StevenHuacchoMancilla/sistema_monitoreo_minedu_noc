<?php

namespace App\Models;

use App\Enums\AffectedWanNode;
use App\Enums\FollowupStatus;
use App\Enums\ListaLleeEstado;
use App\Enums\ManagementClassification;
use App\Enums\ManagementScope;
use App\Enums\MineduReason;
use App\Enums\RecoveryReviewStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Incident extends Model
{
    public const DETECTION_MANUAL_PARTIAL = 'MANUAL_PARTIAL';

    public const DETECTION_PREVENTIVE = 'PREVENTIVE';

    /** Correctivo de mantenimiento programado con el colegio operativo (no es caída PRTG). */
    public const DETECTION_MAINTENANCE = 'MAINTENANCE';

    public const DETECTION_HISTORICAL = 'HISTORICAL';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'recovered_at' => 'datetime',
            'prtg_down_started_at' => 'datetime',
            'prtg_up_at' => 'datetime',
            'last_contact_at' => 'datetime',
            'followup_status' => FollowupStatus::class,
            'management_classification' => ManagementClassification::class,
            'management_scope' => ManagementScope::class,
            'recovery_review_status' => RecoveryReviewStatus::class,
            'affected_wan_node' => AffectedWanNode::class,
            'escalated_from_partial' => 'boolean',
            'recovered_while_managing' => 'boolean',
            'reopened_from_management' => 'boolean',
            'is_grave_incident' => 'boolean',
            'grave_opened_at' => 'datetime',
            'grave_closed_at' => 'datetime',
            'is_requirement_case' => 'boolean',
            'requirement_opened_at' => 'datetime',
            'requirement_closed_at' => 'datetime',
            'minedu_reason' => MineduReason::class,
            'lista_llee_estado' => ListaLleeEstado::class,
            'clock_paused_at' => 'datetime',
            'clock_pause_seconds' => 'integer',
            'clock_pauses' => 'array',
            'recovery_reviewed_at' => 'datetime',
            'school_snapshot' => 'array',
            'network_snapshot' => 'array',
        ];
    }

    public function isOpenGrave(): bool
    {
        return (bool) $this->is_grave_incident && $this->grave_closed_at === null;
    }

    public function isOpenRequirement(): bool
    {
        return (bool) $this->is_requirement_case && $this->requirement_closed_at === null;
    }

    /**
     * Otro requerimiento abierto del mismo colegio (excluye $this).
     * Un colegio solo debe tener un requerimiento abierto a la vez.
     */
    public function otherOpenRequirementForSchool(): ?self
    {
        if ($this->school_id === null) {
            return null;
        }

        return static::query()
            ->where('school_id', $this->school_id)
            ->where('is_requirement_case', true)
            ->whereNull('requirement_closed_at')
            ->when($this->id, fn ($q) => $q->where('id', '!=', $this->id))
            ->orderBy('requirement_opened_at')
            ->orderBy('id')
            ->first();
    }

    /**
     * Otra incidencia (grave) abierta del mismo colegio (excluye $this).
     */
    public function otherOpenGraveForSchool(): ?self
    {
        if ($this->school_id === null) {
            return null;
        }

        return static::query()
            ->where('school_id', $this->school_id)
            ->where('is_grave_incident', true)
            ->whereNull('grave_closed_at')
            ->when($this->id, fn ($q) => $q->where('id', '!=', $this->id))
            ->orderBy('grave_opened_at')
            ->orderBy('id')
            ->first();
    }

    /**
     * Scope: ocultar tickets de Pendiente de cierre si el colegio ya tiene otra incidencia abierta.
     * Evita remarcar como incidencia un ticket viejo recuperado (duplicados TSS).
     *
     * @param  \Illuminate\Database\Eloquent\Builder<\App\Models\Incident>  $query
     * @return \Illuminate\Database\Eloquent\Builder<\App\Models\Incident>
     */
    public function scopeWithoutSchoolOpenGraveConflict($query)
    {
        return $query->whereNotExists(function ($q) {
            $q->selectRaw('1')
                ->from('incidents as open_graves')
                ->whereColumn('open_graves.school_id', 'incidents.school_id')
                ->where('open_graves.is_grave_incident', true)
                ->whereNull('open_graves.grave_closed_at')
                ->whereColumn('open_graves.id', '!=', 'incidents.id');
        });
    }

    /**
     * Mantenimiento abierto (correctivo/preventivo): ticket is_maintenance ABIERTO
     * o detection_source MAINTENANCE sin cierre.
     */
    public function isOpenMaintenance(): bool
    {
        if ($this->followup_status === FollowupStatus::Cerrado) {
            return false;
        }

        $this->loadMissing('serviceTicket');
        $ticket = $this->serviceTicket;
        if ($ticket !== null) {
            if ($ticket->status === ServiceTicket::STATUS_CLOSED) {
                return false;
            }
            if ($ticket->is_maintenance) {
                return true;
            }
        }

        return $this->detection_source === self::DETECTION_MAINTENANCE;
    }

    /**
     * Sticky de re-caída PRTG (mismo ticket): grave / mantener en gestión aún caído / mantenimiento.
     * Mantener en gestión ya operativo no reabre este caso: la caída nueva es otro ticket.
     * Requerimiento abierto tampoco reutiliza ticket (sigue en su cola y la recuperación
     * no lo manda a Pendiente de cierre).
     */
    public function isStickyOpen(): bool
    {
        return $this->isOpenGrave()
            || $this->isOpenRequirement()
            || $this->isKeptInManagement()
            || $this->isOpenMaintenance();
    }

    /**
     * Sticky que absorbe re-caídas PRTG (sin requerimiento).
     * Mantener en gestión solo absorbe mientras esa misma caída sigue abajo.
     */
    public function absorbsPrtgRecaida(): bool
    {
        if ($this->isOpenGrave() || $this->isOpenMaintenance()) {
            return true;
        }

        return $this->isKeptInManagement() && $this->recovered_at === null;
    }

    /**
     * Mantenido en gestión: el caso sigue abierto aunque PRTG ya esté operativo.
     * Si el colegio vuelve a caer, esa caída abre otro ticket; este no se reutiliza.
     */
    public function isKeptInManagement(): bool
    {
        if ($this->followup_status === FollowupStatus::Cerrado) {
            return false;
        }
        if ($this->recovery_review_status !== RecoveryReviewStatus::ContinueMonitoring) {
            return false;
        }
        $followup = $this->followup_status;

        return $followup instanceof FollowupStatus
            && in_array($followup->value, FollowupStatus::managingValues(), true);
    }

    public function isManualPartial(): bool
    {
        return $this->detection_source === self::DETECTION_MANUAL_PARTIAL;
    }

    public function isPreventive(): bool
    {
        return $this->detection_source === self::DETECTION_PREVENTIVE;
    }

    public function isMaintenanceCase(): bool
    {
        return $this->detection_source === self::DETECTION_MAINTENANCE
            || $this->serviceTicket?->is_maintenance === true
            || ServiceTicket::isMaintenanceCause($this->root_cause_code);
    }

    public function serviceTicket(): HasOne
    {
        return $this->hasOne(ServiceTicket::class);
    }

    /** Caídas reales. Preventivo, mantenimiento programado e histórico no entran en colas de caída. */
    public function scopeFalls($query)
    {
        return $query->where(function ($q) {
            $q->whereNull('detection_source')
                ->orWhereNotIn('detection_source', [
                    self::DETECTION_PREVENTIVE,
                    self::DETECTION_MAINTENANCE,
                    self::DETECTION_HISTORICAL,
                ]);
        });
    }

    public function school(): BelongsTo
    {
        return $this->belongsTo(School::class);
    }

    public function networkAssignment(): BelongsTo
    {
        return $this->belongsTo(NetworkAssignment::class);
    }

    public function sensor(): BelongsTo
    {
        return $this->belongsTo(PrtgSensor::class, 'prtg_sensor_id');
    }

    public function updates(): HasMany
    {
        return $this->hasMany(IncidentUpdate::class)->orderByDesc('id');
    }

    public function managements(): HasMany
    {
        return $this->hasMany(IncidentManagement::class)->orderByDesc('id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(IncidentAttachment::class)->orderByDesc('id');
    }

    public function fieldDispatches(): HasMany
    {
        return $this->hasMany(FieldDispatch::class)->orderByDesc('id');
    }

    public function activeFieldDispatch(): HasMany
    {
        return $this->hasMany(FieldDispatch::class)->active()->orderByDesc('id');
    }

    public function trackingRecords(): HasMany
    {
        return $this->hasMany(TrackingRecord::class)->orderByDesc('id');
    }

    public function activeTracking(): HasMany
    {
        return $this->hasMany(TrackingRecord::class)->notClosed()->orderByDesc('id');
    }

    public function lastManagedContact(): BelongsTo
    {
        return $this->belongsTo(SchoolContact::class, 'last_managed_contact_id');
    }

    public function scopeActive($query)
    {
        return $query->whereNull('recovered_at');
    }

    public function scopeForClosingReport($query)
    {
        // TIPO 1 activo, o recuperado con "Seguir en reporte" (internet intermitente).
        return $query
            ->where('management_classification', ManagementClassification::ContactConfirmed->value)
            ->where(function ($q) {
                $q->whereNull('recovered_at')
                    ->orWhere('recovery_review_status', RecoveryReviewStatus::ContinueMonitoring->value);
            });
    }
}
