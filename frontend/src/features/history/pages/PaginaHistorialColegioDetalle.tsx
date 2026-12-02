import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Eye,
  GraduationCap,
  ImageDown,
  MapPin,
  MessageSquareText,
  Pencil,
  Radio,
  RefreshCw,
} from 'lucide-react'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { Boton } from '../../../components/ui/Boton'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/Estados'
import { CaseStatusBadge, PrtgStatusBadge } from '../../../components/monitoring/InsigniasEstado'
import { InsigniaEnergia } from '../../../components/monitoring/InsigniaEnergia'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import {
  DataTableContainer,
  IsoDateTimeCell,
  Truncate,
} from '../../../components/ui/MarcoTablaDatos'
import { FormField, Input, Select } from '../../../components/ui/ControlesFormulario'
import { BarraPaginacion } from '../../../components/ui/BarraPaginacion'
import { useAuth } from '../../auth/context/ContextoAuth'
import { useManualSync } from '../../dashboard/hooks/useDashboard'
import { InsigniaDesajusteUbicacion } from '../../locations/components/InsigniaDesajusteUbicacion'
import { formatRelativeDateTime } from '../../../lib/fechaHora'
import { inputClassName, statusTone, techBadgeClass } from '../../../lib/tokensUi'
import { downloadTicketImageFromIncidentId } from '../../incidents/lib/imagenTicket'
import {
  PanelComentariosIncidente,
  type ComentariosPanelState,
} from '../../incidents/components/PanelComentariosIncidente'
import { SelectorCausaRaiz } from '../../incidents/components/SelectorCausaRaiz'
import { PanelAdjuntosEvidencia } from '../../incidents/components/PanelAdjuntosEvidencia'
import { PanelInformeVisita, type InformeVisitaHandle } from '../../incidents/components/PanelInformeVisita'
import { endpoints } from '../../../api/endpoints'
import { LISTA_ESTADO_OPTIONS } from '../../reports/types/reporteOperativo'
import {
  fetchSchoolHistoryIncidents,
  fetchSchoolHistoryOverview,
  incidentCaseFilePath,
  updateHistoryIncidentCategory,
} from '../api/apiHistorial'
import { PanelSlaMensualColegio } from '../components/PanelSlaMensualColegio'
import type { SchoolHistoryCategory, SchoolHistoryIncidentRow } from '../types/historial'

const detailTextareaClass = `${inputClassName} !h-auto min-h-24 resize-y py-2`

const HISTORY_TABS: Array<{
  id: SchoolHistoryCategory
  label: string
  hint: string
}> = [
  { id: 'caidas_normales', label: 'Caídas normales', hint: 'Mayoría operativa: caídas PRTG sin avería / req / mant.' },
  { id: 'averias', label: 'Averías', hint: 'Quejas y caídas de enlace MINEDU / incidencias graves.' },
  { id: 'enlace_parcial', label: 'Enlace parcial', hint: 'Un WAN caído con Ping operativo (doble WAN / P2P).' },
  { id: 'requerimientos', label: 'Requerimientos', hint: 'Casos marcados como requerimiento.' },
  { id: 'mantenimientos', label: 'Mantenimientos', hint: 'Tickets de mantenimiento preventivo o correctivo.' },
]

export function PaginaHistorialColegioDetalle() {
  const { schoolId } = useParams()
  const id = Number(schoolId)
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const client = useQueryClient()
  const { prtg } = useManualSync()

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [status, setStatus] = useState('ALL')
  const [scope, setScope] = useState('')
  const [ticketSearch, setTicketSearch] = useState('')
  const [category, setCategory] = useState<SchoolHistoryCategory>('caidas_normales')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [editRow, setEditRow] = useState<SchoolHistoryIncidentRow | null>(null)
  const [editCategory, setEditCategory] = useState<SchoolHistoryCategory>('caidas_normales')
  const [editCauseGroup, setEditCauseGroup] = useState('')
  const [editCauseCode, setEditCauseCode] = useState('')
  const [editDetail, setEditDetail] = useState('')
  const [editLista, setEditLista] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [confirmCause, setConfirmCause] = useState<null | 'incomplete' | 'clear'>(null)
  const visitRef = useRef<InformeVisitaHandle>(null)
  const [pngBusyId, setPngBusyId] = useState<number | null>(null)
  const [pngError, setPngError] = useState<string | null>(null)
  const [comentariosPanel, setComentariosPanel] = useState<ComentariosPanelState | null>(null)

  const overview = useQuery({
    queryKey: ['history', 'school', id, 'overview'],
    queryFn: () => fetchSchoolHistoryOverview(id),
    enabled: Number.isFinite(id) && id > 0,
  })

  const incidents = useQuery({
    queryKey: [
      'history',
      'school',
      id,
      'incidents',
      category,
      dateFrom,
      dateTo,
      status,
      scope,
      ticketSearch,
      page,
      perPage,
    ],
    queryFn: () =>
      fetchSchoolHistoryIncidents(id, {
        category,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        status: status === 'ALL' ? undefined : status,
        scope: scope || undefined,
        q: ticketSearch.trim() || undefined,
        page,
        per_page: perPage,
      }),
    enabled: Number.isFinite(id) && id > 0,
    placeholderData: keepPreviousData,
  })

  const school = overview.data?.school
  const network = overview.data?.network
  const monitoring = overview.data?.monitoring
  const statistics = overview.data?.statistics
  const rows = incidents.data?.data ?? []
  const meta = incidents.data?.meta
  const categoryCounts = statistics?.por_categoria
  const activeTab = HISTORY_TABS.find((tab) => tab.id === category) ?? HISTORY_TABS[0]

  const cid = network?.cid ?? null
  const tech = network?.tecnologia_acceso ?? null
  const titleCid = cid ? `CID ${cid}` : `Colegio #${id}`
  const place = [school?.provincia, school?.distrito].filter(Boolean).join(' · ')
  const hasActive = (statistics?.caidas_activas ?? 0) > 0

  const incidentEdit = useQuery({
    queryKey: ['incidents', editRow?.id],
    queryFn: () => endpoints.incidentDetail(editRow!.id),
    enabled: editRow != null,
  })

  const reclassify = useMutation({
    mutationFn: async (mode: 'set' | 'clear' | 'keep') => {
      if (!editRow) throw new Error('Sin caso seleccionado.')
      const body: Parameters<typeof updateHistoryIncidentCategory>[1] = {
        category: editCategory,
        detail: editDetail.trim() || null,
        lista_estado: editLista || null,
      }
      if (mode === 'set') {
        body.root_cause_group_code = editCauseGroup.trim()
        body.root_cause_code = editCauseCode.trim()
      } else if (mode === 'clear') {
        body.root_cause_group_code = null
        body.root_cause_code = null
      }
      await updateHistoryIncidentCategory(editRow.id, body)
      if (visitRef.current) await visitRef.current.save()
    },
    onSuccess: async () => {
      setConfirmCause(null)
      setEditError(null)
      setEditRow(null)
      await client.invalidateQueries({ queryKey: ['history', 'school', id] })
    },
    onError: (err: unknown) =>
      setEditError(err instanceof Error ? err.message : 'No se pudo guardar la corrección.'),
  })

  const requestSave = (forced?: 'set' | 'clear' | 'keep') => {
    if (!editRow) return
    if (forced) {
      reclassify.mutate(forced)
      return
    }
    const group = editCauseGroup.trim()
    const code = editCauseCode.trim()
    if (group && code) {
      reclassify.mutate('set')
      return
    }
    if (!group && !code) {
      const had = Boolean(editRow.root_cause_group_code || editRow.root_cause_code)
      if (had) setConfirmCause('clear')
      else reclassify.mutate('keep')
      return
    }
    setConfirmCause('incomplete')
  }

  const refreshAll = async () => {
    await Promise.all([overview.refetch(), incidents.refetch()])
  }

  const clearFilters = () => {
    setDateFrom('')
    setDateTo('')
    setStatus('ALL')
    setScope('')
    setTicketSearch('')
    setPage(1)
  }

  return (
    <DisenoApp
      bare
      syncing={prtg.isPending}
      onRefresh={() => void refreshAll()}
      onSyncPrtg={() => prtg.mutate()}
    >
      <div className="mb-4">
        <Link
          to="/history/schools"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Historial por colegio
        </Link>
      </div>

      {overview.isLoading ? <LoadingState /> : null}
      {overview.isError ? (
        <ErrorState message={overview.error instanceof Error ? overview.error.message : 'Error'} />
      ) : null}

      {school && statistics ? (
        <div className="space-y-5">
          <section className="rounded-md border border-noc-border bg-noc-surface">
            <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start md:justify-between md:p-6">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  Historial operativo
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
                    {titleCid}
                  </h1>
                  <PrtgStatusBadge status={monitoring?.estado_actual} />
                  {hasActive ? <Insignia tone="danger">Caída activa</Insignia> : null}
                  {statistics.total_caidas > 1 ? (
                    <Insignia
                      tone="warning"
                      title={`${statistics.total_caidas} caídas registradas de este colegio`}
                    >
                      Reincidencia ×{statistics.total_caidas}
                    </Insignia>
                  ) : null}
                </div>
                <p className="mt-1 text-[15px] font-medium text-slate-700 dark:text-slate-200">
                  {[school.codigo_local, school.local_educativo].filter(Boolean).join(' · ') || 'Sin nombre'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <InsigniaEnergia energy={school.energy_type} />
                  {tech ? (
                    <span
                      className={`inline-flex rounded-md px-2.5 py-1 text-[12px] font-semibold ${techBadgeClass(tech)}`}
                    >
                      {tech}
                    </span>
                  ) : null}
                  {school.ambito ? (
                    <span
                      className={`inline-flex rounded-md px-2.5 py-1 text-[12px] font-semibold ${
                        school.ambito.toUpperCase().includes('URBAN')
                          ? statusTone.info.badge
                          : statusTone.warning.badge
                      }`}
                    >
                      {school.ambito.toUpperCase().includes('URBAN') ? 'Urbana' : 'Rural'}
                    </span>
                  ) : null}
                  <InsigniaDesajusteUbicacion
                    compact
                    info={{
                      location_mismatch: school.location_mismatch,
                      provincia: school.provincia,
                      distrito: school.distrito,
                      prtg_province: network?.prtg_province,
                      prtg_district: network?.prtg_district,
                      admin_provincia: school.admin_provincia,
                      admin_distrito: school.admin_distrito,
                      location_source: school.location_source,
                    }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                  {place ? (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      Zona PRTG: {place}
                    </span>
                  ) : null}
                  {network?.nodo_pop ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      Nodo/POP: {network.nodo_pop}
                    </span>
                  ) : null}
                  {school.admin_provincia || school.admin_distrito ? (
                    <span className="inline-flex items-center gap-1.5">
                      Admin: {[school.admin_provincia, school.admin_distrito].filter(Boolean).join(' · ') || '—'}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Boton type="button" variant="secondary" size="sm" onClick={() => void refreshAll()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  Actualizar
                </Boton>
                <Boton type="button" variant="secondary" size="sm" onClick={() => navigate(`/schools/${id}`)}>
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden />
                  Ver ficha maestra
                </Boton>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-md border border-noc-border bg-noc-surface">
            <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Resumen del colegio</h2>
            </div>
            <dl className="grid grid-cols-2 divide-slate-100 sm:grid-cols-3 xl:grid-cols-5 xl:divide-x dark:divide-slate-800">
              <Metric label="Total caídas" value={String(statistics.total_caidas)} />
              <Metric label="Tickets" value={String(statistics.tickets_total ?? 0)} />
              <Metric label="Tickets abiertos" value={String(statistics.tickets_abiertos ?? 0)} />
              <Metric label="Recuperaciones" value={String(statistics.recuperaciones)} />
              <Metric label="Caídas activas" value={String(statistics.caidas_activas)} />
              <Metric label="Tiempo total caído" value={statistics.tiempo_total_caido ?? '—'} />
              <Metric label="Última caída" value={formatRelativeDateTime(statistics.ultima_caida)} />
              <Metric label="Última recuperación" value={formatRelativeDateTime(statistics.ultima_recuperacion)} />
              <Metric label="Duración promedio" value={statistics.duracion_promedio ?? '—'} />
              <Metric label="Mayor caída" value={statistics.mayor_caida ?? '—'} />
            </dl>
            <div className="border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">Últimos 30 días</p>
              <dl className="mt-1 grid grid-cols-3">
                <Metric label="Caídas" value={String(statistics.ultimos_30_dias.caidas)} />
                <Metric label="Duración total" value={statistics.ultimos_30_dias.duracion_total ?? '—'} />
                <Metric label="Promedio" value={statistics.ultimos_30_dias.promedio ?? '—'} />
              </dl>
            </div>
          </section>

          <PanelSlaMensualColegio
            schoolId={id}
            schoolLabel={
              [
                network?.cid ? `CID ${network.cid}` : null,
                school.local_educativo,
              ]
                .filter(Boolean)
                .join(' · ') || `Colegio ${id}`
            }
          />

          <section className="overflow-hidden rounded-md border border-noc-border bg-noc-surface">
            <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-50">Tickets del colegio</h2>
                  <p className="mt-0.5 text-[12px] text-slate-500">{activeTab.hint}</p>
                </div>
                <div className="flex items-center gap-2">
                  {meta ? (
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-[12px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                      {meta.total.toLocaleString('es-PE')} registro{meta.total === 1 ? '' : 's'}
                    </span>
                  ) : null}
                  <Boton type="button" size="sm" variant="ghost" onClick={clearFilters}>
                    Limpiar
                  </Boton>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {HISTORY_TABS.map((tab) => {
                  const count = categoryCounts?.[tab.id] ?? 0
                  const selected = category === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setCategory(tab.id)
                        setPage(1)
                      }}
                      className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                        selected
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {tab.label} <span className="tabular-nums opacity-70">{count}</span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <FormField label="Fecha desde">
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value)
                      setPage(1)
                    }}
                  />
                </FormField>
                <FormField label="Fecha hasta">
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value)
                      setPage(1)
                    }}
                  />
                </FormField>
                <FormField label="Estado">
                  <Select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option value="ALL">Todos</option>
                    <option value="RECOVERED">Recuperadas</option>
                    <option value="ACTIVE">Siguen caídas</option>
                  </Select>
                </FormField>
                <FormField label="PEXT / PINT">
                  <Select
                    value={scope}
                    onChange={(e) => {
                      setScope(e.target.value)
                      setPage(1)
                    }}
                  >
                    <option value="">Todos</option>
                    <option value="PEXT">PEXT</option>
                    <option value="PINT">PINT</option>
                  </Select>
                </FormField>
                <FormField label="Buscar ticket">
                  <Input
                    value={ticketSearch}
                    onChange={(e) => {
                      setTicketSearch(e.target.value)
                      setPage(1)
                    }}
                    placeholder="TGS_258839_1…"
                  />
                </FormField>
              </div>
              {pngError ? <p className="mt-3 text-sm text-red-600">{pngError}</p> : null}
            </div>

            <div className="p-0">
              {incidents.isLoading ? (
                <div className="p-5">
                  <LoadingState />
                </div>
              ) : null}
              {incidents.isError ? (
                <div className="p-5">
                  <ErrorState
                    message={incidents.error instanceof Error ? incidents.error.message : 'Error'}
                  />
                </div>
              ) : null}
              {!incidents.isLoading && rows.length === 0 ? (
                <div className="p-5">
                  <EmptyState title="Sin incidencias" description="No hay incidencias con los filtros actuales." />
                </div>
              ) : null}
              {rows.length > 0 ? (
                <>
                  <DataTableContainer className="rounded-none border-0 shadow-none">
                    <table className="w-full min-w-[1120px] border-collapse text-left text-[13px]">
                      <colgroup>
                        <col className="w-[9.5rem]" />
                        <col className="w-[7.5rem]" />
                        <col className="w-[7.5rem]" />
                        <col className="w-[5.75rem]" />
                        <col className="w-[9rem]" />
                        <col className="w-[7rem]" />
                        <col />
                        <col className="w-[8.5rem]" />
                        <col className="w-[5.5rem]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-950/50">
                          <th className={histTh}>Ticket</th>
                          <th className={histTh}>
                            <span className="block">Caída</span>
                            <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">
                              fecha · hora
                            </span>
                          </th>
                          <th className={histTh}>
                            <span className="block">Recuperación</span>
                            <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">
                              fecha · hora
                            </span>
                          </th>
                          <th className={histTh}>Duración</th>
                          <th className={histTh}>Estado actual</th>
                          <th className={histTh}>Gestión</th>
                          <th className={histTh}>Último seguimiento</th>
                          <th className={`${histTh} hidden lg:table-cell`}>Cerrado por</th>
                          <th className={`${histTh} sticky right-0 z-10 bg-slate-50/95 text-right dark:bg-slate-950/80`}>
                            Ver
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {rows.map((row) => (
                          <tr
                            key={row.id}
                            className="group transition-colors hover:bg-blue-50/40 dark:hover:bg-slate-800/50"
                          >
                            <td className={histTd} title={row.reincidencia.label ?? undefined}>
                              {row.ticket_code ? (
                                <div>
                                  <span className="font-mono text-[12px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                                    {row.ticket_code}
                                  </span>
                                  {row.category && row.category !== 'caidas_normales' ? (
                                    <span
                                      className={`mt-1 block w-fit rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                        row.category === 'mantenimientos'
                                          ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
                                          : row.category === 'requerimientos'
                                            ? 'bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200'
                                            : row.category === 'enlace_parcial'
                                              ? 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                                              : 'bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                      }`}
                                    >
                                      {row.category_label}
                                      {row.is_maintenance && row.ticket_kind_label ? ` · ${row.ticket_kind_label}` : ''}
                                    </span>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                                  Sin ticket
                                </span>
                              )}
                            </td>
                            <td className={histTd}>
                              <IsoDateTimeCell value={row.started_at} />
                            </td>
                            <td className={histTd}>
                              {row.recovered_at ? (
                                <IsoDateTimeCell
                                  value={row.recovered_at}
                                  hint={
                                    row.same_day ? (
                                      <span className="text-emerald-600 dark:text-emerald-400">· mismo día</span>
                                    ) : null
                                  }
                                />
                              ) : (
                                <span className="font-semibold text-red-700 dark:text-red-400">Sigue caída</span>
                              )}
                            </td>
                            <td className={`${histTd} whitespace-nowrap font-medium tabular-nums text-slate-800 dark:text-slate-100`}>
                              {row.duration ?? '—'}
                            </td>
                            <td className={histTd}>
                              <CaseStatusBadge status={row.case_status} />
                            </td>
                            <td className={histTd}>
                              {row.managements_count > 0 ? (
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                  {row.managements_count} gestión{row.managements_count === 1 ? '' : 'es'}
                                </span>
                              ) : (
                                <span className="text-slate-400">Sin gestión</span>
                              )}
                              {row.management_scope ? (
                                <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                                  {row.management_scope}
                                </span>
                              ) : null}
                            </td>
                            <td className={histTd}>
                              <LastFollowup row={row} />
                            </td>
                            <td className={`${histTd} hidden lg:table-cell`}>
                              {row.tracking?.closed_at ? (
                                <span className="block min-w-0">
                                  <Truncate className="font-medium" title={row.tracking.closed_by_name}>
                                    {row.tracking.closed_by_name ?? '—'}
                                  </Truncate>
                                  <span className="block text-[11px] tabular-nums text-slate-500">
                                    {formatRelativeDateTime(row.tracking.closed_at)}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="sticky right-0 z-10 bg-white px-3 py-3 text-right group-hover:bg-blue-50/40 dark:bg-slate-900 dark:group-hover:bg-slate-800/50">
                              <div className="inline-flex items-center justify-end gap-1">
                                {isAdmin ? (
                                  <button
                                    type="button"
                                    title="Editar caso cerrado (solo admin)"
                                    aria-label={`Editar caso ${row.ticket_code ?? row.id}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-700 transition hover:border-slate-200 hover:bg-slate-100 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
                                    onClick={() => {
                                      setEditError(null)
                                      setConfirmCause(null)
                                      setEditRow(row)
                                      setEditCategory(row.category ?? 'caidas_normales')
                                      setEditCauseGroup(row.root_cause_group_code ?? '')
                                      setEditCauseCode(row.root_cause_code ?? '')
                                      setEditDetail(row.detail_text ?? '')
                                      setEditLista(row.lista_estado ?? '')
                                    }}
                                  >
                                    <Pencil className="h-4 w-4" aria-hidden />
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  title="Ver comentarios y fotos"
                                  aria-label={`Ver comentarios de ${row.ticket_code ?? `caída ${row.id}`}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-sky-700 transition hover:border-sky-200 hover:bg-sky-50 dark:text-sky-300 dark:hover:border-sky-800 dark:hover:bg-sky-950/40"
                                  onClick={() =>
                                    setComentariosPanel({
                                      incidentId: row.id,
                                      kind: 'detalle',
                                      cid,
                                      local: school?.local_educativo ?? null,
                                      ticket: row.ticket_code,
                                    })
                                  }
                                >
                                  <MessageSquareText className="h-4 w-4" aria-hidden />
                                </button>
                                {row.ticket_code ? (
                                  <button
                                    type="button"
                                    title={`Descargar imagen ${row.ticket_code}`}
                                    aria-label={`Descargar imagen ${row.ticket_code}`}
                                    disabled={pngBusyId === row.id}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-teal-700 transition hover:border-teal-200 hover:bg-teal-50 disabled:opacity-50 dark:text-teal-300 dark:hover:border-teal-800 dark:hover:bg-teal-950/40"
                                    onClick={() => {
                                      setPngError(null)
                                      setPngBusyId(row.id)
                                      void downloadTicketImageFromIncidentId(row.id)
                                        .catch((err: unknown) =>
                                          setPngError(
                                            err instanceof Error ? err.message : 'No se pudo generar la imagen.',
                                          ),
                                        )
                                        .finally(() => setPngBusyId(null))
                                    }}
                                  >
                                    <ImageDown className="h-4 w-4" aria-hidden />
                                  </button>
                                ) : null}
                                <Link
                                  to={incidentCaseFilePath(row.id)}
                                  title="Ver historial del ticket / caída"
                                  aria-label={`Ver ${row.ticket_code ?? `caída ${row.id}`}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-blue-700 transition hover:border-blue-200 hover:bg-blue-50 dark:text-blue-300 dark:hover:border-blue-800 dark:hover:bg-blue-950/40"
                                >
                                  <Eye className="h-4 w-4" aria-hidden />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </DataTableContainer>
                  {meta ? (
                    <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                      <BarraPaginacion
                        page={meta.current_page}
                        lastPage={meta.last_page}
                        total={meta.total}
                        perPage={meta.per_page}
                        pageSizeOptions={[10, 25, 50]}
                        onPageChange={setPage}
                        onPerPageChange={(n) => {
                          setPerPage(n)
                          setPage(1)
                        }}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {editRow ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4">
          <form
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"
            onSubmit={(e) => {
              e.preventDefault()
              if (confirmCause === 'clear') requestSave('clear')
              else if (confirmCause === 'incomplete') requestSave('keep')
              else requestSave()
            }}
          >
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Editar caso</h2>
            <p className="mt-1 text-sm text-slate-500">
              Solo administradores. Corrige categoría, causa, estado de lista, comentario, detalle de evento e imágenes
              {editRow.ticket_code ? ` · ${editRow.ticket_code}` : ''}.
            </p>
            <div className="mt-4 space-y-4">
              <FormField label="Categoría">
                <Select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as SchoolHistoryCategory)}
                >
                  {HISTORY_TABS.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <SelectorCausaRaiz
                groupCode={editCauseGroup}
                causeCode={editCauseCode}
                onGroupChange={(next) => {
                  setConfirmCause(null)
                  setEditCauseGroup(next)
                  setEditCauseCode('')
                }}
                onCauseChange={(next) => {
                  setConfirmCause(null)
                  setEditCauseCode(next)
                }}
              />
              <FormField label="Estado de lista">
                <Select value={editLista} onChange={(e) => setEditLista(e.target.value)}>
                  <option value="">Sin estado de lista</option>
                  {LISTA_ESTADO_OPTIONS.map((estado) => (
                    <option key={estado} value={estado}>
                      {estado}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Detalle / comentario">
                <textarea
                  className={detailTextareaClass}
                  value={editDetail}
                  onChange={(e) => setEditDetail(e.target.value)}
                  placeholder="Reemplaza el texto incorrecto (ej. comentario de ONU / led rojo)"
                />
              </FormField>
              {incidentEdit.isLoading ? (
                <p className="text-sm text-slate-500">Cargando detalle de evento…</p>
              ) : incidentEdit.isError ? (
                <p className="text-sm text-red-600">
                  No se pudo cargar el detalle de evento. El comentario igual se puede guardar.
                </p>
              ) : incidentEdit.data ? (
                <PanelInformeVisita
                  ref={visitRef}
                  incidentId={editRow.id}
                  ticket={incidentEdit.data.ticket}
                  schoolName={incidentEdit.data.colegio.local_educativo ?? school?.local_educativo ?? null}
                  tss={incidentEdit.data.colegio.current_sequence}
                  readOnly={false}
                  embedded
                  onSaved={() => {}}
                />
              ) : null}
              <EditEvidencias incidentId={editRow.id} />
            </div>
            {confirmCause ? (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="font-medium">
                  {confirmCause === 'clear'
                    ? 'La causa raíz quedará vacía.'
                    : 'Grupo y causa raíz no están completos.'}
                </p>
                <p className="mt-1 text-[13px] leading-snug">
                  {confirmCause === 'clear'
                    ? 'Si aceptas, se borra la causa y se guardan el comentario, el detalle de evento y el resto. Luego se cierra esta ventana.'
                    : 'Si aceptas, la causa raíz se queda como está y se guardan el comentario, el detalle de evento y el resto. Luego se cierra esta ventana.'}
                </p>
              </div>
            ) : null}
            {editError ? <p className="mt-3 text-sm text-red-600">{editError}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <Boton
                type="button"
                variant="secondary"
                disabled={reclassify.isPending}
                onClick={() => {
                  if (confirmCause) {
                    setConfirmCause(null)
                    return
                  }
                  setEditRow(null)
                }}
              >
                {confirmCause ? 'Seguir editando' : 'Cancelar'}
              </Boton>
              <Boton type="submit" loading={reclassify.isPending} disabled={incidentEdit.isLoading}>
                {confirmCause ? 'Aceptar y guardar' : 'Guardar'}
              </Boton>
            </div>
          </form>
        </div>
      ) : null}

      {comentariosPanel ? (
        <PanelComentariosIncidente
          panel={comentariosPanel}
          onClose={() => setComentariosPanel(null)}
          showEvidence
        />
      ) : null}
    </DisenoApp>
  )
}

function EditEvidencias({ incidentId }: { incidentId: number }) {
  const attachments = useQuery({
    queryKey: ['incidents', incidentId, 'attachments'],
    queryFn: () => endpoints.listAttachments(incidentId),
  })

  return (
    <PanelAdjuntosEvidencia
      incidentId={incidentId}
      attachments={attachments.data?.data ?? []}
      readOnly={false}
    />
  )
}

const histTh =
  'px-3 py-3 text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase dark:text-slate-400'

const histTd = 'px-3 py-3 align-top text-slate-700 dark:text-slate-300'

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="truncate text-[10px] font-semibold tracking-[0.12em] text-slate-500 uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-slate-950 dark:text-slate-50">
        {value}
      </dd>
    </div>
  )
}

function LastFollowup({ row }: { row: SchoolHistoryIncidentRow }) {
  if (row.cause) {
    return (
      <Truncate lines={2} title={row.cause} className="text-slate-600 dark:text-slate-400">
        {row.cause}
      </Truncate>
    )
  }
  if (row.followup_label) {
    return <span className="text-slate-500 dark:text-slate-400">{row.followup_label}</span>
  }
  if (row.ticket_code) {
    return <span className="font-mono text-[12px] text-slate-600 dark:text-slate-300">{row.ticket_code}</span>
  }
  return <span className="text-slate-400">—</span>
}
