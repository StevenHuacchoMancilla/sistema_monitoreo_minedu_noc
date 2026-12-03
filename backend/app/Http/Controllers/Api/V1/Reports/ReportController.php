<?php

namespace App\Http\Controllers\Api\V1\Reports;

use App\Domain\Reports\Services\ClosingReportService;
use App\Domain\Reports\Services\GeneralReportService;
use App\Domain\Reports\Services\ListaLleeDayService;
use App\Domain\Reports\Services\SolicitudesEnlaceService;
use App\Domain\Reports\Services\MineduAttendanceReportService;
use App\Domain\Reports\Services\OperationalReportService;
use App\Enums\ListaLleeEstado;
use App\Enums\ManagementClassification;
use App\Enums\ManagementScope;
use App\Enums\MineduReason;
use App\Http\Controllers\Controller;
use App\Models\Incident;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function __construct(
        private readonly OperationalReportService $operational,
        private readonly ListaLleeDayService $listaDays,
        private readonly ClosingReportService $closing,
        private readonly GeneralReportService $general,
        private readonly MineduAttendanceReportService $minedu,
    ) {}

    public function operational(Request $request): JsonResponse
    {
        $data = $request->validate([
            'classification' => ['nullable', Rule::in(ManagementClassification::operableValues())],
            'province' => ['nullable', 'string', 'max:120'],
            'district' => ['nullable', 'string', 'max:120'],
            'scope' => ['nullable', Rule::in(ManagementScope::values())],
            'technology' => ['nullable', 'string', 'max:32'],
            'search' => ['nullable', 'string', 'max:120'],
            'active_only' => ['nullable', 'boolean'],
            'lista_estado' => ['nullable', Rule::in(ListaLleeEstado::values())],
            'zona' => ['nullable', 'string', 'max:40'],
            'day' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $day = $data['day'] ?? $this->listaDays->todayDate();

        return response()->json($this->listaDays->reportForDate($day, $data));
    }

    public function general(Request $request): JsonResponse
    {
        return response()->json($this->general->report($this->generalFilters($request)));
    }

    public function generalXlsx(Request $request): StreamedResponse
    {
        return $this->general->downloadXlsx($this->generalFilters($request));
    }

    /**
     * @return array<string, mixed>
     */
    private function generalFilters(Request $request): array
    {
        $mineduAllowed = array_merge(MineduReason::operableValues(), ['SIN_RAZON']);

        $data = $request->validate([
            'period' => ['nullable', 'string', Rule::in(['today', 'yesterday', 'day', 'range', 'all'])],
            'day' => ['nullable', 'date_format:Y-m-d'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'provincia' => ['nullable', 'string', 'max:120'],
            'distrito' => ['nullable', 'string', 'max:120'],
            'search' => ['nullable', 'string', 'max:120'],
            // Uno o varios: "CAIDA_ENLACE,QUEJA" o minedu[]=...
            'minedu' => ['nullable'],
            'estado' => ['nullable', 'string', Rule::in(['ACTIVO', 'RECUPERADO', 'ABIERTOS', 'CERRADOS'])],
            // Filtro «Seguimiento» = estado de LISTA DE LLEE (Averias, Descartes en curso, …).
            'seguimiento' => ['nullable', 'string', Rule::in(ListaLleeEstado::values())],
            'tecnologia' => ['nullable', 'string', 'max:32'],
            'causa_grupo' => ['nullable', 'string', 'max:8'],
            'causa_codigo' => ['nullable', 'string', 'max:16'],
            'cerrado_por' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:200'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:10000'],
        ]);

        $rawMinedu = $data['minedu'] ?? null;
        $mineduList = [];
        if (is_array($rawMinedu)) {
            $mineduList = $rawMinedu;
        } elseif (is_string($rawMinedu) && trim($rawMinedu) !== '') {
            $mineduList = preg_split('/\s*,\s*/', trim($rawMinedu)) ?: [];
        }
        $mineduList = array_values(array_filter(
            array_map(fn ($v) => strtoupper(trim((string) $v)), $mineduList),
            fn ($v) => $v !== '' && in_array($v, $mineduAllowed, true)
        ));
        $data['minedu'] = $mineduList;

        return $data;
    }

    public function closingPreview(): JsonResponse
    {
        return response()->json($this->closing->preview());
    }

    /** ESTADO de LISTA DE LLEE: lo elige el operador (día de hoy). */
    public function updateListaEstado(Request $request, Incident $incident): JsonResponse
    {
        $data = $request->validate([
            'lista_estado' => ['nullable', 'string', Rule::in(ListaLleeEstado::values())],
        ]);

        $value = $data['lista_estado'] ?? null;
        if ($value !== null && $value !== '') {
            $this->listaDays->setEstado($incident, ListaLleeEstado::from((string) $value));
        } else {
            $incident->lista_llee_estado = null;
            $incident->save();
            $this->listaDays->ensureToday();
        }

        $estado = $incident->fresh()?->lista_llee_estado instanceof ListaLleeEstado
            ? $incident->lista_llee_estado
            : null;

        $inclusion = $this->listaDays->inclusionFor($incident);

        return response()->json([
            'incident_id' => $incident->id,
            'lista_estado' => $estado?->value,
            'lista_estado_tone' => $estado?->tone(),
            'lista_estado_group' => $estado?->group(),
            'incluir_reporte' => $inclusion['incluir_reporte'],
            'en_informe' => $inclusion['en_informe'],
        ]);
    }

    /** El operador elige si esta fila (que no es Averías) entra al informe final. */
    public function updateListaIncluir(Request $request, Incident $incident): JsonResponse
    {
        $data = $request->validate([
            'incluir' => ['required', 'boolean'],
        ]);

        return response()->json($this->listaDays->setIncluirReporte($incident, (bool) $data['incluir']));
    }

    /** DETALLE de LISTA DE LLEE: solo texto del operador (día de hoy). */
    public function updateListaDetalle(Request $request, Incident $incident): JsonResponse
    {
        $data = $request->validate([
            'detalle' => ['nullable', 'string', 'max:5000'],
        ]);

        $this->listaDays->setDetalle($incident, $data['detalle'] ?? null);

        return response()->json([
            'incident_id' => $incident->id,
            'detalle' => $incident->fresh()?->lista_detalle,
        ]);
    }

    public function closingXlsx(): StreamedResponse
    {
        return $this->closing->downloadXlsx();
    }

    public function mineduPreview(): JsonResponse
    {
        return response()->json($this->minedu->preview());
    }

    public function mineduXlsx(): StreamedResponse
    {
        return $this->minedu->downloadXlsx();
    }

    public function solicitudes(SolicitudesEnlaceService $solicitudes): JsonResponse
    {
        return response()->json($solicitudes->build());
    }

    public function solicitudesXlsx(SolicitudesEnlaceService $solicitudes): StreamedResponse
    {
        return $solicitudes->downloadXlsx();
    }
}
