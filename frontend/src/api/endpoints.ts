import { apiDelete, apiGet, apiPost, apiPut, apiUploadFormData, API_URL } from './clienteHttp'
import type {
  Concentration,
  ConcentrationZone,
  DashboardSummary,
  IncidentAttachment,
  IncidentDetail,
  IncidentGestionPayload,
  OutageRow,
  SchoolDetail,
} from '../types/api'
import type { PrtgDashboard } from '../features/dashboard-prtg/types/dashboardPrtg'
import type {
  ClosingPreviewResponse,
  ManagementPayload,
  OperationalReportResponse,
} from '../features/reports/types/reporteOperativo'
import type { GeneralReportResponse } from '../features/reports/types/reporteGeneral'
import type { SolicitudesEnlaceResponse } from '../features/reports/types/solicitudes'
import type { TicketeraPayload, TicketeraTimeline } from '../features/ticketera/types/ticketera'
import type { ExcelGoogleComparacion } from '../features/excel-google/types'
import type {
  ContactPayload,
  NetworkAssignmentPayload,
  SchoolGeneralPayload,
  SchoolListResponse,
} from '../features/schools/types/colegio'

function toQuery(params: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') q.set(k, v)
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const endpoints = {
  dashboardSummary: () => apiGet<DashboardSummary>('/dashboard/summary'),
  dashboardPrtg: () => apiGet<PrtgDashboard>('/dashboard/prtg'),
  outages: (q = '') =>
    apiGet<{ data: OutageRow[] }>(`/dashboard/outages${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  managing: (q = '') =>
    apiGet<{ data: OutageRow[] }>(`/dashboard/managing${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  concentrations: () => apiGet<{ data: Concentration[] }>('/dashboard/concentrations'),
  concentrationZone: (provincia: string, distrito: string) =>
    apiGet<ConcentrationZone>(
      `/dashboard/concentrations/zone${toQuery({ provincia, distrito })}`,
    ),
  massOutages: () => apiGet<{ data: Concentration[] }>('/dashboard/mass-outages'),
  massOutageNodo: (nodo: string) =>
    apiGet<ConcentrationZone>(`/dashboard/mass-outages/nodo${toQuery({ nodo })}`),
  schools: (params: Record<string, string | undefined | null> = {}) =>
    apiGet<SchoolListResponse>(`/schools${toQuery(params)}`),
  schoolDetail: (id: number) => apiGet<SchoolDetail>(`/schools/${id}`),
  createSchool: (body: SchoolGeneralPayload) => apiPost<SchoolDetail>('/schools', body),
  updateSchool: (id: number, body: SchoolGeneralPayload) => apiPut<SchoolDetail>(`/schools/${id}`, body),
  deactivateSchool: (id: number) => apiPost<SchoolDetail>(`/schools/${id}/deactivate`),
  reactivateSchool: (id: number) => apiPost<SchoolDetail>(`/schools/${id}/reactivate`),
  updateAssignment: (schoolId: number, assignmentId: number, body: NetworkAssignmentPayload) =>
    apiPut<{ assignment: unknown; school: SchoolDetail }>(
      `/schools/${schoolId}/assignments/${assignmentId}`,
      body,
    ),
  reassignCid: (schoolId: number, body: NetworkAssignmentPayload & { cid: string }) =>
    apiPost<{ assignment: unknown; school: SchoolDetail }>(`/schools/${schoolId}/reassign-cid`, body),
  createContact: (schoolId: number, body: ContactPayload) =>
    apiPost(`/schools/${schoolId}/contacts`, body),
  updateContact: (schoolId: number, contactId: number, body: ContactPayload) =>
    apiPut(`/schools/${schoolId}/contacts/${contactId}`, body),
  deactivateContact: (schoolId: number, contactId: number) =>
    apiPost(`/schools/${schoolId}/contacts/${contactId}/deactivate`),
  incidentDetail: (id: number) => apiGet<IncidentDetail>(`/incidents/${id}`),
  incidentPrtgOutages: (id: number) =>
    apiGet<{
      source: 'prtg' | 'sheet' | 'none'
      cid: string
      sensor: string | null
      sensor_name: string | null
      ignored_under_minute: number
      outages: Array<{ start: string; end: string | null; seconds: number }>
      message: string | null
      from: string | null
      to: string | null
      incident_id?: number
      summary: {
        caidas: number
        levantamientos: number
        patron: 'continuo' | 'intermitente' | 'sin_datos'
        still_down: boolean
      }
    }>(`/incidents/${id}/prtg-outages`),
  updateIncident: (id: number, body: IncidentGestionPayload) =>
    apiPut<IncidentDetail>(`/incidents/${id}`, body),
  applyIncidentManagement: (id: number, body: ManagementPayload) =>
    apiPost<IncidentDetail>(`/incidents/${id}/managements`, body),
  updateIncidentManagement: (incidentId: number, managementId: number, detail: string) =>
    apiPut<IncidentDetail>(`/incidents/${incidentId}/managements/${managementId}`, { detail }),
  deleteIncidentManagement: (incidentId: number, managementId: number) =>
    apiDelete<IncidentDetail>(`/incidents/${incidentId}/managements/${managementId}`),
  clockStop: (id: number, action: 'start' | 'end') =>
    apiPost<IncidentDetail>(`/incidents/${id}/clock-stop`, { action }),
  lookupSchool: (q: string) =>
    apiGet<{ data: {
      school_id: number | null
      assignment_id: number
      cid: string | null
      tss: number | null
      local_educativo: string | null
      codigo_local: string | null
      provincia: string | null
      distrito: string | null
      open_case?: {
        incident_id: number
        followup_status?: string | null
        followup_label?: string | null
        ticket_code?: string | null
        location: string
        is_grave?: boolean
        is_requirement?: boolean
        is_maintenance?: boolean
        message: string
      } | null
    } | null }>(`/incidents/lookup?q=${encodeURIComponent(q)}`),
  createManualTicket: (body: {
    q: string
    detail?: string | null
    kind?: 'CORRECTIVO' | 'PREVENTIVO' | 'ASIGNACION_LIBRE'
    minedu_reason?: string | null
    root_cause_group_code: string
    root_cause_code: string
    arrived_at?: string | null
    departed_at?: string | null
    restored_at?: string | null
    technician_name?: string | null
    technician_phone?: string | null
    activities?: string | null
    materials?: string | null
  }) => apiPost<IncidentDetail>('/incidents/manual', body),
  createPreventiveTicket: (body: {
    q: string
    detail?: string | null
    opened_at?: string | null
    minedu_reason?: string | null
    root_cause_group_code: string
    root_cause_code: string
    arrived_at?: string | null
    departed_at?: string | null
    restored_at?: string | null
    technician_name?: string | null
    technician_phone?: string | null
    activities?: string | null
    materials?: string | null
  }) => apiPost<IncidentDetail>('/incidents/preventive', body),
  ensureIncidentTicket: (id: number, body: {
    kind: 'CORRECTIVO' | 'PREVENTIVO' | 'ASIGNACION_LIBRE'
    detail?: string | null
    arrived_at?: string | null
    departed_at?: string | null
    restored_at?: string | null
    technician_name?: string | null
    technician_phone?: string | null
    activities?: string | null
    materials?: string | null
  }) => apiPost<IncidentDetail>(`/incidents/${id}/ensure-ticket`, body),
  listMaintenance: (params: Record<string, string | number | undefined | null> = {}) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v != null && v !== '') q.set(k, String(v))
    }
    const s = q.toString()
    return apiGet<{
      data: Array<Record<string, unknown>>
      meta: {
        total: number
        page: number
        per_page: number
        last_page: number
        status: string
        open_count: number
        closed_count: number
      }
    }>(`/incidents/maintenance${s ? `?${s}` : ''}`)
  },
  saveVisit: (id: number, body: {
    opened_at?: string | null
    restored_at?: string | null
    closed_at?: string | null
    arrived_at?: string | null
    departed_at?: string | null
    technician_name?: string | null
    technician_phone?: string | null
    polygon?: string | null
    visit_reason?: string | null
    activities?: string | null
    materials?: string | null
  }) => apiPut<IncidentDetail>(`/incidents/${id}/visit`, body),
  listAttachments: (id: number) =>
    apiGet<{ data: IncidentAttachment[] }>(`/incidents/${id}/attachments`),
  uploadAttachment: (id: number, file: File) => {
    const form = new FormData()
    form.append('file', file, file.name || 'evidencia.jpg')
    return apiUploadFormData<{ data: IncidentAttachment }>(`/incidents/${id}/attachments`, form)
  },
  deleteAttachment: (id: number, attachmentId: number) =>
    apiDelete<{ ok: boolean }>(`/incidents/${id}/attachments/${attachmentId}`),
  createManualPartial: (body: {
    school_id?: number
    network_assignment_id?: number
    cid?: string
    affected_wan_node: 'PRINCIPAL' | 'SECUNDARIO'
    detail?: string
  }) => apiPost<IncidentDetail>('/incidents/manual-partial', body),
  recoveryReview: (
    id: number,
    body: {
      action: 'ACKNOWLEDGE' | 'CONTINUE_MONITORING' | 'ADD_NOTE'
      observation?: string
    },
  ) => apiPost<IncidentDetail>(`/incidents/${id}/recovery-review`, body),
  reporteOperativo: (params: Record<string, string | undefined | null> = {}) =>
    apiGet<OperationalReportResponse>(`/reports/operational${toQuery(params)}`),
  updateListaEstado: (incidentId: number, lista_estado: string | null) =>
    apiPut<{
      incident_id: number
      lista_estado: string | null
      lista_estado_tone: string | null
      lista_estado_group: string | null
      incluir_reporte?: boolean | null
      en_informe?: boolean
    }>(`/incidents/${incidentId}/lista-estado`, { lista_estado }),
  updateListaIncluir: (incidentId: number, incluir: boolean) =>
    apiPut<{
      incident_id: number
      incluir_reporte: boolean | null
      en_informe: boolean
    }>(`/incidents/${incidentId}/lista-incluir`, { incluir }),
  updateListaDetalle: (incidentId: number, detalle: string | null) =>
    apiPut<{ incident_id: number; detalle: string | null }>(`/incidents/${incidentId}/lista-detalle`, {
      detalle,
    }),
  reporteGeneral: (params: Record<string, string | undefined | null> = {}) =>
    apiGet<GeneralReportResponse>(`/reports/general${toQuery(params)}`),
  closingPreview: () => apiGet<ClosingPreviewResponse>('/reports/closing-preview'),
  mineduReport: () =>
    apiGet<{
      total: number
      groups: Array<{ key: string; label: string; total: number }>
      rows: Array<Record<string, string | number | null>>
    }>('/reports/minedu'),
  solicitudesEnlace: () => apiGet<SolicitudesEnlaceResponse>('/reports/solicitudes', { timeoutMs: 120_000 }),
  solicitudesXlsxUrl: () => `${API_URL}/reports/solicitudes.xlsx`,
  closingXlsxUrl: () => `${API_URL}/reports/closing.xlsx`,
  mineduXlsxUrl: () => `${API_URL}/reports/minedu.xlsx`,
  generalReportXlsxUrl: (params: Record<string, string | undefined | null> = {}) =>
    `${API_URL}/reports/general.xlsx${toQuery(params)}`,
  ticketera: (fresh = false) => apiGet<TicketeraPayload>(`/ticketera${fresh ? '?fresh=1' : ''}`),
  ticketeraTimeline: (cid: string, from: string, to: string) =>
    apiGet<TicketeraTimeline>(`/ticketera/timeline${toQuery({ cid, from, to })}`),
  syncPrtg: () => apiPost<Record<string, unknown>>('/sync/prtg', undefined, { timeoutMs: 30_000 }),
  incidentsPendienteCierre: () =>
    apiGet<{
      data: Array<Record<string, unknown>>
      filters?: { nodos: string[]; tecnologias: string[]; energias: string[] }
    }>('/incidents/queues/pendiente-cierre'),
  incidentsGraves: (params?: { status?: 'open' | 'closed' }) =>
    apiGet<{ data: Array<Record<string, unknown>> }>(
      `/incidents/queues/graves${params?.status && params.status !== 'open' ? `?status=${params.status}` : ''}`,
    ),
  incidentsRequerimientos: () =>
    apiGet<{ data: Array<Record<string, unknown>> }>('/incidents/queues/requerimientos'),
  incidentsEnlaceParcial: () =>
    apiGet<{ data: Array<Record<string, unknown>> }>('/incidents/queues/enlace-parcial'),
  markIncidentGrave: (id: number, observation?: string) =>
    apiPost(`/incidents/${id}/mark-grave`, { observation }),
  closeIncidentGrave: (id: number, observation?: string, closedAt?: string) =>
    apiPost(`/incidents/${id}/close-grave`, { observation, closed_at: closedAt }),
  closeIncidentRequirement: (id: number, observation?: string, closedAt?: string) =>
    apiPost(`/incidents/${id}/close-requirement`, { observation, closed_at: closedAt }),
  deleteIncidentRequirement: (id: number) =>
    apiDelete<{ ok: boolean; deleted_incident_id: number }>(`/incidents/${id}/requirement`),
  deleteIncidentMaintenance: (id: number) =>
    apiDelete<{ ok: boolean; deleted_incident_id: number }>(`/incidents/${id}/maintenance`),
  deleteIncidentPendienteCierre: (id: number) =>
    apiDelete<{ ok: boolean; deleted_incident_id: number }>(`/incidents/${id}/pendiente-cierre`),
  keepIncidentManaging: (id: number, observation?: string) =>
    apiPost(`/incidents/${id}/keep-managing`, { observation }),
  closeIncidentTicket: (
    id: number,
    observation?: string,
    listaActivo = true,
    closedAt?: string,
    comment?: string,
  ) =>
    apiPost(`/incidents/${id}/close-ticket`, {
      observation,
      lista_activo: listaActivo,
      closed_at: closedAt,
      comment,
    }),
  assignmentPrtgSensors: (assignmentId: number) =>
    apiGet<{
      assignment_id: number
      cid: string | null
      data: Array<{
        id: number
        name: string
        sensor_role: string | null
        last_value: string | null
        unit: string | null
        normalized_status: string | null
        down_since: string | null
      }>
    }>(`/assignments/${assignmentId}/prtg-sensors`),
  prtgProvinces: () =>
    apiGet<{
      data: Array<{ name: string; district_count: number; assignment_count: number }>
      meta: { source: string; count: number }
    }>('/prtg/locations/provinces'),
  prtgDistricts: (province?: string) =>
    apiGet<{
      data: Array<{ name: string; province: string; assignment_count: number }>
      meta: { source: string; province: string | null; count: number }
    }>(`/prtg/locations/districts${toQuery({ province })}`),
  excelGoogleComparar: (params: {
    desde: number
    periodo: 'hoy' | 'desde' | 'rango'
    desde_hora?: string
    hasta_hora?: string
  }) =>
    apiGet<ExcelGoogleComparacion>(
      `/excel-google/comparar${toQuery({
        desde: String(params.desde),
        periodo: params.periodo,
        desde_hora: params.desde_hora,
        hasta_hora: params.hasta_hora,
      })}`,
    ),
  prtgLocationTree: () =>
    apiGet<{
      data: Array<{
        province: string
        districts: Array<{ name: string; assignment_count: number }>
        assignment_count: number
      }>
      meta: { source: string; provinces: number; districts: number }
    }>('/prtg/locations/tree'),
}
