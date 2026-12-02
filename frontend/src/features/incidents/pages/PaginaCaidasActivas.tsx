import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Activity,
  Clock3,
  Eye,
  History,
  Hourglass,
  ImageDown,
  ListFilter,
  MessageSquareText,
  Network,
  RefreshCw,
  ScrollText,
  Sparkles,
  SquarePen,
  Ticket,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import { useAuth } from '../../auth/context/ContextoAuth'
import { borrarFiltro, guardarFiltro, leerFiltro } from '../../../lib/filtrosSesion'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { EncabezadoPagina } from '../../../components/ui/EncabezadoPagina'
import { SectionCard } from '../../../components/ui/Tarjeta'
import { TarjetaFiltro } from '../../../components/ui/TarjetaFiltro'
import { FormField, Input, SearchField, Select } from '../../../components/ui/ControlesFormulario'
import { TarjetaMetrica } from '../../../components/ui/TarjetaMetrica'
import { GrillaMetricas } from '../../../components/ui/GrillaMetricas'
import { Boton } from '../../../components/ui/Boton'
import { BotonIcono } from '../../../components/ui/BotonIcono'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { BarraPaginacion } from '../../../components/ui/BarraPaginacion'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/Estados'
import {
  DataTableContainer,
  IsoDateTimeCell,
  tdDateClassName,
  Truncate,
  tableClassName,
  tdClassName,
  thClassName,
  theadClassName,
  trClassName,
} from '../../../components/ui/MarcoTablaDatos'
import { FollowupBadge, PrtgStatusBadge } from '../../../components/monitoring/InsigniasEstado'
import { InsigniaEnergia } from '../../../components/monitoring/InsigniaEnergia'
import { FOLLOWUP_LABELS } from '../../../components/ui/Insignia'
import { useValorDebounce } from '../../../lib/useValorDebounce'
import { useAhora } from '../../../lib/useAhora'
import { formatDuration, formatTime, limaDateKey } from '../../../lib/fechaHora'
import { useDashboardSummary, useManualSync, useOutages } from '../../dashboard/hooks/useDashboard'
import { CamposFiltroUbicacionPrtg } from '../../locations/components/CamposFiltroUbicacionPrtg'
import { InsigniaDesajusteUbicacion } from '../../locations/components/InsigniaDesajusteUbicacion'
import { ModalGestionIncidente } from '../components/ModalGestionIncidente'
import {
  PanelComentariosIncidente,
  type ComentariosPanelState,
} from '../components/PanelComentariosIncidente'
import { ModalRegistrarCaidaEnlace } from '../components/ModalRegistrarCaidaEnlace'
import { ModalTicketManual } from '../components/ModalTicketManual'
import {
  LISTA_ESTADO_BADGE,
  LISTA_ESTADO_OPTIONS,
  type ListaLleeEstado,
} from '../../reports/types/reporteOperativo'

/** Valor especial: casos sin opción Lista asignada. */
const LISTA_FILTER_NONE = '__NONE__'
import { ModalGenerarTicket } from '../components/ModalGenerarTicket'
import { downloadTicketImageFromIncidentId } from '../lib/imagenTicket'
import { descargarReporteServicioPng } from '../lib/descargarReporteServicioPng'
import type { OutageRow } from '../../../types/api'

const outageTd = `${tdClassName} !align-top`
const NEW_MINUTES = 15
const HOUR_MINUTES = 60

const MANAGING = new Set(['EN_GESTION', 'EN_DESCARTE', 'EN_ESPERA', 'ESCALADO', 'TECNICO_EN_CAMPO'])

const FOLLOWUP_FILTERS = [
  { value: '', label: 'Todos' },
  { value: 'EN_GESTION_GROUP', label: 'En gestión (cualquiera)' },
  { value: 'PENDIENTE_CONTACTO', label: FOLLOWUP_LABELS.PENDIENTE_CONTACTO },
  { value: 'EN_GESTION', label: FOLLOWUP_LABELS.EN_GESTION },
  { value: 'EN_DESCARTE', label: FOLLOWUP_LABELS.EN_DESCARTE },
  { value: 'EN_ESPERA', label: FOLLOWUP_LABELS.EN_ESPERA },
  { value: 'ESCALADO', label: FOLLOWUP_LABELS.ESCALADO },
  { value: 'TECNICO_EN_CAMPO', label: FOLLOWUP_LABELS.TECNICO_EN_CAMPO },
]

type DurationBucket = '' | 'new' | 'mid' | 'long'

const DURATION_FILTERS: Array<{ value: DurationBucket; label: string }> = [
  { value: '', label: 'Cualquiera' },
  { value: 'new', label: `Menos de ${NEW_MINUTES} min` },
  { value: 'mid', label: `${NEW_MINUTES}–${HOUR_MINUTES} min` },
  { value: 'long', label: 'Más de 1 h' },
]

/** Segundos desde un instante ISO con el reloj local; la duración nunca usa last_check. */
function elapsedSeconds(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null
  const started = Date.parse(iso)
  return Number.isNaN(started) ? null : Math.max(0, Math.floor((nowMs - started) / 1000))
}

function downClock(row: OutageRow, source: 'incident' | 'current_down'): string | null {
  if (source === 'current_down') return row.current_down_started_at ?? row.started_at
  return row.started_at
}

function inManagement(row: OutageRow): boolean {
  return Boolean(row.in_management) || Boolean(row.reopened_from_management) || MANAGING.has(row.followup_status ?? '')
}

const RECENT_DOWN_MINUTES = 30

/**
 * Reciente = Ping CAÍDO hace menos de 30 min (caída nueva para el NOC).
 * Si venía de parcial, se mira la hora en que pasó a caído (no el inicio del amarillo).
 * Si el caso ya está en gestión, un flap parcial→caído no vuelve a marcar «Reciente».
 */
function isRecentFullDown(row: OutageRow, nowMs: number): boolean {
  if (row.estado_prtg !== 'CAIDO') return false
  if (inManagement(row)) return false
  const escalatedSeconds = elapsedSeconds(row.escalated_at, nowMs)
  if (escalatedSeconds !== null) {
    return escalatedSeconds < RECENT_DOWN_MINUTES * 60
  }
  const seconds = elapsedSeconds(downClock(row, 'current_down'), nowMs)
  return seconds !== null && seconds < RECENT_DOWN_MINUTES * 60
}

function ambitoLabel(ambito?: string | null): 'Urbano' | 'Rural' | null {
  const value = (ambito ?? '').toUpperCase()
  if (value.includes('URBAN')) return 'Urbano'
  if (value.includes('RURAL')) return 'Rural'
  return null
}

/** Horas SLA en “2 h 15 min” (ventana 08:00–16:00). */
function formatSlaConsumed(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  if (h <= 0 && m <= 0) return '0 min'
  if (h <= 0) return `${m} min`
  return `${h} h ${String(m).padStart(2, '0')} min`
}

function isPartialRow(row: OutageRow): boolean {
  return row.estado_prtg === 'PARCIAL' || Boolean(row.is_intermittent_watch) || Boolean(row.is_link_outage)
}

function reportKey(row: OutageRow): string | null {
  if (row.incident_id != null) return `i-${row.incident_id}`
  if (row.assignment_id != null) return `a-${row.assignment_id}`
  if (row.cid) return `c-${row.cid}`
  return null
}

function rowKey(row: OutageRow): string {
  if (row.incident_id != null) return `i-${row.incident_id}`
  return `w-${row.assignment_id ?? row.cid ?? 'x'}`
}

function bucketOf(seconds: number | null): DurationBucket {
  if (seconds === null) return ''
  if (seconds < NEW_MINUTES * 60) return 'new'
  if (seconds < HOUR_MINUTES * 60) return 'mid'
  return 'long'
}

const DURATION_CLASS: Record<DurationBucket, string> = {
  '': 'text-slate-500',
  new: 'text-sky-700 dark:text-sky-300',
  mid: 'text-amber-700 dark:text-amber-300',
  long: 'text-red-700 dark:text-red-300',
}

export function PaginaCaidasActivas({
  title = 'Caídas activas',
  description = 'Ping CAÍDO en PRTG y caídas de un enlace (doble WAN) mientras el colegio sigue en línea. La duración se calcula desde el inicio de la incidencia.',
  tableTitle = 'Caídas en curso',
  emptyTitle = 'No existen caídas activas.',
  emptyDescription = 'Todos los locales monitoreados están operativos.',
  filter,
  presetFollowup,
  showReopenedFilter = false,
  durationSource = 'incident',
  showManagementTag = false,
  showManagementFilter = false,
  source = 'outages',
  clockTitle,
  durationCaption = 'Fallo por PRTG',
}: {
  title?: string
  description?: string
  tableTitle?: string
  emptyTitle?: string
  emptyDescription?: string
  filter?: (row: OutageRow) => boolean
  presetFollowup?: string
  /** En gestión: filtrar solo recaídas o excluirlas. */
  showReopenedFilter?: boolean
  /** incident = historial de la incidencia; current_down = downtime actual de PRTG. */
  durationSource?: 'incident' | 'current_down'
  showManagementTag?: boolean
  showManagementFilter?: boolean
  /** outages = caídas de este momento. managing = tickets abiertos en gestión. */
  source?: 'outages' | 'managing'
  clockTitle?: string
  durationCaption?: string
}) {
  const [searchParams] = useSearchParams()
  const filterKey = `noc.filtros.caidas.${title}`
  const storedFilters = leerFiltro(filterKey)
  const [search, setSearch] = useState(storedFilters.search ?? '')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [followup, setFollowup] = useState(storedFilters.followup ?? presetFollowup ?? '')
  const [listaEstado, setListaEstado] = useState(storedFilters.listaEstado ?? '')
  const [reopenedScope, setReopenedScope] = useState<'' | 'only' | 'exclude'>(
    storedFilters.reopenedScope === 'only' || storedFilters.reopenedScope === 'exclude' ? storedFilters.reopenedScope : '',
  )
  const [managementScope, setManagementScope] = useState<'' | 'managing' | 'new'>(
    storedFilters.managementScope === 'managing' || storedFilters.managementScope === 'new' ? storedFilters.managementScope : '',
  )
  const [provincia, setProvincia] = useState(searchParams.get('provincia') ?? storedFilters.provincia ?? '')
  const [distrito, setDistrito] = useState(searchParams.get('distrito') ?? storedFilters.distrito ?? '')
  const [tecnologia, setTecnologia] = useState(storedFilters.tecnologia ?? '')
  const [fromDate, setFromDate] = useState(storedFilters.fromDate ?? '')
  const [toDate, setToDate] = useState(storedFilters.toDate ?? '')
  const [duration, setDuration] = useState<DurationBucket>((storedFilters.duration as DurationBucket) || '')
  const [manageId, setManageId] = useState<number | null>(null)
  const [comentariosPanel, setComentariosPanel] = useState<ComentariosPanelState | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [reportKeys, setReportKeys] = useState<Set<string>>(new Set())
  const [reportBusy, setReportBusy] = useState(false)
  const [bulkIds, setBulkIds] = useState<number[] | null>(null)
  const [ticketRow, setTicketRow] = useState<OutageRow | null>(null)
  const [pngBusyId, setPngBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [linkOutageOpen, setLinkOutageOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const client = useQueryClient()
  const { user } = useAuth()
  const canManage = Boolean(user?.permissions?.includes('incidents.manage'))
  const now = useAhora()

  // Cada cola guarda su filtro. Solo Limpiar lo borra; un restablecimiento no lo toca.
  useEffect(() => {
    guardarFiltro(filterKey, {
      search,
      followup,
      listaEstado,
      reopenedScope,
      managementScope,
      provincia,
      distrito,
      tecnologia,
      fromDate,
      toDate,
      duration,
    })
  }, [
    filterKey,
    search,
    followup,
    listaEstado,
    reopenedScope,
    managementScope,
    provincia,
    distrito,
    tecnologia,
    fromDate,
    toDate,
    duration,
  ])

  useEffect(() => {
    setProvincia(searchParams.get('provincia') ?? '')
    setDistrito(searchParams.get('distrito') ?? '')
    setPage(1)
  }, [searchParams])

  const searchLive = useValorDebounce(search.trim())
  const outages = useOutages(searchLive, 30_000, source)
  const retainedRows = useRef<{ key: string; rows: OutageRow[] }>({ key: '', rows: [] })
  const openedLabel = clockTitle ?? (durationSource === 'current_down' ? 'Caída actual' : 'Caída')
  const summary = useDashboardSummary(30_000)
  const { prtg } = useManualSync()
  const syncing = prtg.isPending
  const lastPrtgSync = summary.data?.sync?.prtg?.finished_at ?? null

  // Caídas activas: orden del servidor (started_at DESC).
  // Caídas totales: la columna muestra el downtime actual, así que se ordena por esa hora, la más reciente arriba.
  const { scoped, retainedKeys } = useMemo(() => {
    const data = outages.data?.data ?? []
    const live = filter ? data.filter(filter) : data
    if (!searchLive || !outages.data || outages.isPlaceholderData) {
      if (!searchLive) retainedRows.current = { key: '', rows: [] }
      return { scoped: live, retainedKeys: new Set<string>() }
    }
    if (retainedRows.current.key !== searchLive) {
      retainedRows.current = { key: searchLive, rows: live }
      return { scoped: live, retainedKeys: new Set<string>() }
    }
    const liveKeys = new Set(live.map(rowKey))
    const extras = retainedRows.current.rows
      .filter((row) => !liveKeys.has(rowKey(row)))
      .map((row) => ({ ...row, estado_prtg: 'OPERATIVO' as OutageRow['estado_prtg'] }))
    const merged = [...live, ...extras]
    retainedRows.current = { key: searchLive, rows: merged }
    return { scoped: merged, retainedKeys: new Set(extras.map(rowKey)) }
  }, [outages.data, outages.isPlaceholderData, filter, searchLive])

  const technologies = useMemo(
    () => Array.from(new Set(scoped.map((r) => r.tecnologia).filter((t): t is string => Boolean(t)))).sort(),
    [scoped],
  )

  const kpis = useMemo(() => {
    const counts = { total: scoped.length, new: 0, mid: 0, long: 0, managing: 0, down: 0, operativo: 0 }
    for (const row of scoped) {
      const bucket = bucketOf(elapsedSeconds(downClock(row, durationSource), now))
      if (bucket) counts[bucket]++
      if (inManagement(row)) counts.managing++
      if (row.estado_prtg === 'CAIDO') counts.down++
      else if (row.estado_prtg === 'OPERATIVO') counts.operativo++
    }
    return counts
  }, [scoped, now, durationSource])

  const isManaging = source === 'managing'

  const rows = useMemo(() => {
    const filtered = scoped.filter((r) => {
      if (isManaging) {
        const lista = (r.lista_llee_estado ?? '').trim()
        if (listaEstado === LISTA_FILTER_NONE) {
          if (lista !== '') return false
        } else if (listaEstado && lista !== listaEstado) {
          return false
        }
      } else if (
        followup === 'EN_GESTION_GROUP'
          ? !MANAGING.has(r.followup_status ?? '')
          : followup && r.followup_status !== followup
      ) {
        return false
      }
      if (reopenedScope === 'only' && !r.reopened_from_management) return false
      if (reopenedScope === 'exclude' && r.reopened_from_management) return false
      if (managementScope === 'managing' && !inManagement(r)) return false
      if (managementScope === 'new' && inManagement(r)) return false
      if (provincia && (r.provincia ?? '').toUpperCase() !== provincia.toUpperCase()) return false
      if (distrito && (r.distrito ?? '').toUpperCase() !== distrito.toUpperCase()) return false
      if (tecnologia && (r.tecnologia ?? '').toUpperCase() !== tecnologia.toUpperCase()) return false
      const day = limaDateKey(downClock(r, durationSource))
      if (fromDate && (day === null || day < fromDate)) return false
      if (toDate && (day === null || day > toDate)) return false
      if (duration && bucketOf(elapsedSeconds(downClock(r, durationSource), now)) !== duration) return false
      return true
    })
    if (durationSource !== 'current_down') return filtered
    return [...filtered].sort((a, b) => {
      // 1) Parciales (amarillos) siempre arriba.
      const aPartial = isPartialRow(a) ? 1 : 0
      const bPartial = isPartialRow(b) ? 1 : 0
      if (bPartial !== aPartial) return bPartial - aPartial
      // 2) Caídos recientes (< 30 min) después de los parciales.
      const aRecent = isRecentFullDown(a, now) ? 1 : 0
      const bRecent = isRecentFullDown(b, now) ? 1 : 0
      if (bRecent !== aRecent) return bRecent - aRecent
      // 3) Más nueva primero.
      const aMs = Date.parse(downClock(a, 'current_down') ?? '')
      const bMs = Date.parse(downClock(b, 'current_down') ?? '')
      const aTime = Number.isNaN(aMs) ? 0 : aMs
      const bTime = Number.isNaN(bMs) ? 0 : bMs
      if (bTime !== aTime) return bTime - aTime
      return (b.incident_id ?? 0) - (a.incident_id ?? 0)
    })
  }, [
    scoped,
    isManaging,
    listaEstado,
    followup,
    reopenedScope,
    managementScope,
    provincia,
    distrito,
    tecnologia,
    fromDate,
    toDate,
    duration,
    now,
    durationSource,
  ])

  const lastPage = Math.max(1, Math.ceil(rows.length / perPage))
  const currentPage = Math.min(page, lastPage)
  const pageRows = rows.slice((currentPage - 1) * perPage, currentPage * perPage)
  const canSelectMany = title === 'Pendientes de gestión' && canManage
  const showEnergy = title === 'Pendientes de gestión' || title === 'Caídas totales'
  const canSelectReport = title === 'Caídas totales'
  const showSelect = canSelectMany || canSelectReport
  // En gestión: Acción sticky con 6 iconos (~14.5rem) → más ancho mínimo.
  const tableMinWidth = showSelect
    ? showEnergy
      ? 1480
      : isManaging
        ? 1480
        : 1220
    : showEnergy
      ? 1420
      : isManaging
        ? 1420
        : 1180
  const pageReportKeys = pageRows.map(reportKey).filter((key): key is string => key != null)
  const allReportPageSelected = pageReportKeys.length > 0 && pageReportKeys.every((key) => reportKeys.has(key))
  const pageSelectableIds = pageRows
    .map((row) => row.incident_id)
    .filter((id): id is number => id != null)
  const allPageSelected = pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedIds.has(id))

  const hasFilters = Boolean(
    search ||
      (isManaging ? listaEstado : followup) ||
      reopenedScope ||
      managementScope ||
      provincia ||
      distrito ||
      tecnologia ||
      fromDate ||
      toDate ||
      duration,
  )

  const withPageReset =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value)
      setPage(1)
    }

  const clearFilters = () => {
    borrarFiltro(filterKey)
    retainedRows.current = { key: '', rows: [] }
    setSearch('')
    setFollowup(presetFollowup ?? '')
    setListaEstado('')
    setReopenedScope('')
    setManagementScope('')
    setProvincia('')
    setDistrito('')
    setTecnologia('')
    setFromDate('')
    setToDate('')
    setDuration('')
    setPage(1)
  }

  const refresh = () => {
    void outages.refetch()
    void summary.refetch()
  }

  const recordsLabel =
    rows.length === kpis.total
      ? `${rows.length.toLocaleString('es-PE')} registros`
      : `${rows.length.toLocaleString('es-PE')} de ${kpis.total.toLocaleString('es-PE')}`

  const filterFields = (
    <>
      <SearchField
        label="Buscar"
        className="sm:col-span-2 xl:col-span-2"
        value={search}
        placeholder="CID o TSS"
        onChange={(e) => withPageReset(setSearch)(e.target.value)}
      />
      {isManaging ? (
        <FormField label="Opción lista">
          <Select value={listaEstado} onChange={(e) => withPageReset(setListaEstado)(e.target.value)}>
            <option value="">Todas</option>
            <option value={LISTA_FILTER_NONE}>Sin opción lista</option>
            {LISTA_ESTADO_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </Select>
        </FormField>
      ) : (
        <FormField label="Estado gestión">
          <Select
            value={followup}
            disabled={title === 'Pendientes de gestión' || title === 'Pendientes de contacto' || title === 'Recaída en gestión'}
            onChange={(e) => withPageReset(setFollowup)(e.target.value)}
          >
            {FOLLOWUP_FILTERS.map((f) => (
              <option key={f.value || 'all'} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      {showReopenedFilter ? (
        <FormField label="Recaída">
          <Select
            value={reopenedScope}
            onChange={(e) => withPageReset(setReopenedScope)(e.target.value as '' | 'only' | 'exclude')}
          >
            <option value="">Todas</option>
            <option value="only">Solo recaída en gestión</option>
            <option value="exclude">Sin recaída (primera caída)</option>
          </Select>
        </FormField>
      ) : null}
      {showManagementFilter ? (
        <FormField label="Situación">
          <Select
            value={managementScope}
            onChange={(e) => withPageReset(setManagementScope)(e.target.value as '' | 'managing' | 'new')}
          >
            <option value="">Todas</option>
            <option value="managing">En gestión</option>
            <option value="new">Sin gestión</option>
          </Select>
        </FormField>
      ) : null}
      <CamposFiltroUbicacionPrtg
        province={provincia}
        district={distrito}
        onProvinceChange={withPageReset(setProvincia)}
        onDistrictChange={withPageReset(setDistrito)}
      />
      <FormField label="Tecnología">
        <Select value={tecnologia} onChange={(e) => withPageReset(setTecnologia)(e.target.value)}>
          <option value="">Todas</option>
          {technologies.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label="Caída desde">
        <Input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => withPageReset(setFromDate)(e.target.value)} />
      </FormField>
      <FormField label="Caída hasta">
        <Input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => withPageReset(setToDate)(e.target.value)} />
      </FormField>
      <FormField label="Duración">
        <Select value={duration} onChange={(e) => withPageReset(setDuration)(e.target.value as DurationBucket)}>
          {DURATION_FILTERS.map((d) => (
            <option key={d.value || 'any'} value={d.value}>
              {d.label}
            </option>
          ))}
        </Select>
      </FormField>
    </>
  )

  return (
    <DisenoApp
      bare
      title={title}
      syncing={syncing}
      onRefresh={refresh}
      onSyncPrtg={() => prtg.mutate()}
    >
      {isManaging ? (
        <div className="mb-5 space-y-4">
          <section className="rounded-md border border-noc-border bg-noc-surface">
            <div className="flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-start md:justify-between md:p-6">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  Operación · seguimiento
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-noc-raised text-noc-faint">
                    <Activity className="h-5 w-5" aria-hidden />
                  </span>
                  <h1 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl dark:text-slate-50">
                    {title}
                  </h1>
                  <Insignia tone="info">
                    {kpis.total.toLocaleString('es-PE')} {kpis.total === 1 ? 'abierto' : 'abiertos'}
                  </Insignia>
                </div>
                <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-slate-600 sm:text-[14px] dark:text-slate-300">
                  {description}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
                <span
                  className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400"
                  title="Hora de la última sincronización PRTG finalizada"
                >
                  Sync PRTG {lastPrtgSync ? formatTime(lastPrtgSync) : '—'}
                </span>
                <Boton size="sm" onClick={refresh} loading={outages.isFetching} aria-label="Refrescar En gestión">
                  {!outages.isFetching ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
                  Refrescar
                </Boton>
              </div>
            </div>
          </section>

          <GrillaMetricas dense>
            <TarjetaMetrica label="Total abiertos" value={kpis.total} icon={<Activity />} tone="info" />
            <TarjetaMetrica label={`Abiertos < ${NEW_MINUTES} min`} value={kpis.new} icon={<Sparkles />} tone="info" />
            <TarjetaMetrica label={`${NEW_MINUTES}–${HOUR_MINUTES} min`} value={kpis.mid} icon={<Clock3 />} tone="warning" />
            <TarjetaMetrica label="Más de 1 h" value={kpis.long} icon={<Hourglass />} tone="danger" />
            <TarjetaMetrica label="Caídos PRTG" value={kpis.down} icon={<TriangleAlert />} tone="danger" />
          </GrillaMetricas>

          <section className="rounded-md border border-noc-border bg-noc-surface p-3 md:p-4">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
                  <ListFilter className="h-4 w-4 text-slate-500" aria-hidden />
                  Filtros
                </h2>
                <p className="mt-0.5 text-[12px] text-slate-500">Acota tickets abiertos por ubicación, estado o duración</p>
              </div>
              <Boton type="button" size="sm" variant="ghost" onClick={clearFilters} disabled={!hasFilters}>
                Limpiar
              </Boton>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
              {filterFields}
            </div>
          </section>
        </div>
      ) : (
        <>
          <EncabezadoPagina
            icon={<TriangleAlert className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden />}
            title={title}
            badges={
              <Insignia tone="danger">
                {kpis.total.toLocaleString('es-PE')} {kpis.total === 1 ? 'activa' : 'activas'}
              </Insignia>
            }
            description={description}
            actions={
              <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
                <span
                  className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400"
                  title="Hora de la última sincronización PRTG finalizada"
                >
                  Sync PRTG {lastPrtgSync ? formatTime(lastPrtgSync) : '—'}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {canManage && title === 'Caídas totales' ? (
                    <>
                      <Boton size="sm" variant="secondary" onClick={() => setManualOpen(true)}>
                        Registrar ticket
                      </Boton>
                      <Boton size="sm" variant="secondary" onClick={() => setLinkOutageOpen(true)}>
                        <Network className="h-3.5 w-3.5" aria-hidden />
                        Caída de enlace
                      </Boton>
                    </>
                  ) : null}
                  <Boton size="sm" onClick={refresh} loading={outages.isFetching} aria-label="Refrescar caídas activas">
                    {!outages.isFetching ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
                    Refrescar
                  </Boton>
                </div>
              </div>
            }
          />

          <GrillaMetricas dense>
            <TarjetaMetrica label="Total activas" value={kpis.total} icon={<TriangleAlert />} tone="danger" />
            <TarjetaMetrica
              label={durationSource === 'current_down' ? `Esta caída < ${NEW_MINUTES} min` : `Nuevas < ${NEW_MINUTES} min`}
              value={kpis.new}
              icon={<Sparkles />}
              tone="info"
            />
            <TarjetaMetrica label={`${NEW_MINUTES}–${HOUR_MINUTES} min`} value={kpis.mid} icon={<Clock3 />} tone="warning" />
            <TarjetaMetrica label="Más de 1 h" value={kpis.long} icon={<Hourglass />} tone="danger" />
            <TarjetaMetrica label="En gestión" value={kpis.managing} icon={<Wrench />} tone="cyan" />
          </GrillaMetricas>

          <div className="mb-4">
            <TarjetaFiltro
              actions={
                <Boton type="button" size="sm" variant="ghost" onClick={clearFilters} disabled={!hasFilters}>
                  Limpiar
                </Boton>
              }
            >
              {filterFields}
            </TarjetaFiltro>
          </div>
        </>
      )}

      {(() => {
        const listBody = (
          <>
        {outages.isLoading ? <LoadingState /> : null}
        {outages.isError ? (
          <ErrorState message={outages.error instanceof Error ? outages.error.message : 'Error'} />
        ) : null}
        {!outages.isLoading && !outages.isError && rows.length === 0 ? (
          kpis.total === 0 && !search ? (
            <EmptyState title={emptyTitle} description={emptyDescription} />
          ) : (
            <EmptyState
              title="Sin resultados"
              description={source === 'managing' ? 'Ningún ticket en gestión coincide con los filtros.' : 'Ninguna caída activa coincide con los filtros.'}
            />
          )
        ) : null}

        {actionError ? <p className="mb-3 text-sm text-red-600">{actionError}</p> : null}

        {canSelectReport && rows.length > 0 ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              {reportKeys.size} seleccionados
            </span>
            <Boton
              type="button"
              variant="danger"
              size="sm"
              disabled={reportKeys.size === 0 || reportBusy}
              loading={reportBusy}
              onClick={() => {
                const picked = rows.filter((row) => {
                  const key = reportKey(row)
                  return key != null && reportKeys.has(key)
                })
                setActionError(null)
                setReportBusy(true)
                void descargarReporteServicioPng({
                  kind: 'corte',
                  responsable: user?.name ?? 'NOC',
                  rows: picked.map((row) => ({
                    cid: row.cid,
                    tss: row.tss == null || row.tss === '' ? null : String(row.tss),
                    codigoLocal: row.codigo_local,
                    nodoPop: row.nodo_pop,
                    caidaIso: downClock(row, durationSource),
                  })),
                })
                  .catch((err: unknown) =>
                    setActionError(err instanceof Error ? err.message : 'No se pudo generar el reporte de corte.'),
                  )
                  .finally(() => setReportBusy(false))
              }}
            >
              Imagen de corte
            </Boton>
            {reportKeys.size > 0 ? (
              <Boton type="button" variant="ghost" size="sm" onClick={() => setReportKeys(new Set())}>
                Limpiar
              </Boton>
            ) : null}
          </div>
        ) : null}

        {canSelectMany && rows.length > 0 ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              {selectedIds.size} seleccionados
            </span>
            <Boton
              type="button"
              variant="primary"
              size="sm"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkIds([...selectedIds])}
            >
              Gestionar selección
            </Boton>
            {selectedIds.size > 0 ? (
              <Boton type="button" variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                Limpiar
              </Boton>
            ) : null}
          </div>
        ) : null}

        {retainedKeys.size > 0 ? (
          <p className="mb-3 text-[13px] text-slate-500">
            El filtro sigue activo. Los que ya se restablecieron se quedan en la lista hasta que pulses Limpiar.
          </p>
        ) : null}

        {rows.length > 0 ? (
          <>
            <DataTableContainer
              className={`${outages.isPlaceholderData ? 'opacity-70 transition-opacity' : ''}${isManaging ? ' rounded-xl border-slate-200/80 shadow-none dark:border-slate-800' : ''}`}
            >
              <table className={`${tableClassName} table-fixed`} style={{ minWidth: tableMinWidth }}>
                <colgroup>
                  {showSelect ? <col className="w-10" /> : null}
                  <col className="w-[5.5rem]" />
                  <col className="w-[4.75rem]" />
                  <col className="w-[14rem]" />
                  <col className="w-[9rem]" />
                  <col className="w-[4.5rem]" />
                  {showEnergy ? <col className="w-[7rem]" /> : null}
                  <col className="w-[6.5rem]" />
                  <col className="w-[6.5rem]" />
                  <col className="w-[10.5rem]" />
                  {isManaging ? (
                    <>
                      <col className="w-[6.5rem]" />
                      <col className="w-[7.5rem]" />
                    </>
                  ) : (
                    <col className="w-[9rem]" />
                  )}
                  <col className={isManaging ? 'w-[14.5rem]' : 'w-[7.5rem]'} />
                </colgroup>
                <thead className={theadClassName}>
                  <tr>
                    {showSelect ? (
                      <th className={thClassName}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300"
                          checked={canSelectReport ? allReportPageSelected : allPageSelected}
                          onChange={() => {
                            if (canSelectReport) {
                              setReportKeys((prev) => {
                                const next = new Set(prev)
                                if (allReportPageSelected) pageReportKeys.forEach((key) => next.delete(key))
                                else pageReportKeys.forEach((key) => next.add(key))
                                return next
                              })
                              return
                            }
                            setSelectedIds((prev) => {
                              const next = new Set(prev)
                              if (allPageSelected) {
                                pageSelectableIds.forEach((id) => next.delete(id))
                              } else {
                                pageSelectableIds.forEach((id) => next.add(id))
                              }
                              return next
                            })
                          }}
                          aria-label="Seleccionar las caídas de esta página"
                        />
                      </th>
                    ) : null}
                    <th className={thClassName}>Estado</th>
                    <th className={thClassName}>CID</th>
                    <th className={thClassName}>Local</th>
                    <th className={thClassName}>Ubicación</th>
                    <th className={thClassName}>
                      <span className="block">TSS</span>
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">N° colegio</span>
                    </th>
                    {showEnergy ? (
                      <th className={thClassName} title="Fuente de energía del colegio">
                        Tipo de energía
                      </th>
                    ) : null}
                    <th className={thClassName}>
                      <span className="block">{openedLabel}</span>
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">fecha · hora</span>
                    </th>
                    <th className={thClassName}>
                      <span className="block">Duración</span>
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">
                        {title === 'Caídas totales' ? 'Fallo por PRTG' : durationCaption}
                      </span>
                    </th>
                    <th className={thClassName}>Seguimiento</th>
                    {isManaging ? (
                      <>
                        <th className={thClassName} title="Ámbito del colegio (IMPLEMENTACION)">
                          <span className="block">Ámbito</span>
                          <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">
                            urbano / rural
                          </span>
                        </th>
                        <th className={thClassName} title="Horas efectivas SLA solo 08:00–16:00">
                          <span className="block">SLA consumido</span>
                          <span className="block text-[10px] font-normal normal-case tracking-normal text-slate-400">
                            08:00–16:00
                          </span>
                        </th>
                      </>
                    ) : (
                      <th className={thClassName}>Nodo/POP</th>
                    )}
                    <th
                      className={`${thClassName} sticky right-0 z-30 bg-slate-50 text-right shadow-[-10px_0_12px_-10px_rgba(15,23,42,0.18)] dark:bg-slate-950`}
                    >
                      Acción
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <OutageTableRow
                      key={rowKey(row)}
                      row={row}
                      now={now}
                      canManage={canManage}
                      durationSource={durationSource}
                      durationCaption={durationCaption}
                      showManagementTag={showManagementTag}
                      showEnergy={showEnergy}
                      showSelect={showSelect}
                      retained={retainedKeys.has(rowKey(row))}
                      selectKey={canSelectReport ? reportKey(row) : null}
                      selected={
                        canSelectReport
                          ? reportKey(row) != null && reportKeys.has(reportKey(row) as string)
                          : row.incident_id != null && selectedIds.has(row.incident_id)
                      }
                      onToggleReport={(key) => {
                        setReportKeys((prev) => {
                          const next = new Set(prev)
                          if (next.has(key)) next.delete(key)
                          else next.add(key)
                          return next
                        })
                      }}
                      onToggleSelect={(id) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(id)) next.delete(id)
                          else next.add(id)
                          return next
                        })
                      }}
                      showGenerateTicket={source === 'managing'}
                      showListaOption={isManaging}
                      showAmbitoSla={isManaging}
                      showComentarios={isManaging}
                      pngBusy={row.incident_id != null && pngBusyId === row.incident_id}
                      onManage={setManageId}
                      onOpenComentarios={(kind) => {
                        if (row.incident_id == null) return
                        setComentariosPanel({
                          incidentId: row.incident_id,
                          kind,
                          cid: row.cid,
                          local: row.local_educativo,
                          ticket: row.ticket_code,
                        })
                      }}
                      onGenerateTicket={setTicketRow}
                      onDownloadTicketImage={(id) => {
                        setActionError(null)
                        setPngBusyId(id)
                        void downloadTicketImageFromIncidentId(id)
                          .catch((err: unknown) =>
                            setActionError(err instanceof Error ? err.message : 'No se pudo generar la imagen del ticket.'),
                          )
                          .finally(() => setPngBusyId(null))
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </DataTableContainer>
            <BarraPaginacion
              page={currentPage}
              lastPage={lastPage}
              total={rows.length}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={(n) => {
                setPerPage(n)
                setPage(1)
              }}
            />
          </>
        ) : null}
          </>
        )

        return isManaging ? (
          <section className="overflow-hidden rounded-md border border-noc-border bg-noc-surface">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                  {tableTitle}
                  <span className="ml-2 text-sm font-medium text-slate-400">· listado</span>
                </h2>
                <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
                  Iconos: ver comentarios, detalle de evento, historial, ticket, imagen y gestionar.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-[12px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                {recordsLabel}
              </span>
            </div>
            <div className="p-3 sm:p-4 md:p-5">{listBody}</div>
          </section>
        ) : (
          <SectionCard
            title={tableTitle}
            action={
              <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                {recordsLabel}
              </span>
            }
          >
            {listBody}
          </SectionCard>
        )
      })()}

      {bulkIds !== null && bulkIds.length > 0 ? (
        <ModalGestionIncidente
          incidentId={bulkIds[0]}
          bulkIncidentIds={bulkIds.length > 1 ? bulkIds : undefined}
          initialTab={canManage ? 'management' : 'summary'}
          readOnly={!canManage}
          onClose={() => {
            setBulkIds(null)
            refresh()
            void client.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'active' })
          }}
          onApplied={() => setSelectedIds(new Set())}
        />
      ) : null}

      {manageId !== null && bulkIds === null ? (
        <ModalGestionIncidente
          incidentId={manageId}
          initialTab={canManage ? 'management' : 'summary'}
          readOnly={!canManage}
          onClose={() => {
            setManageId(null)
            refresh()
            void client.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'active' })
          }}
        />
      ) : null}

      {comentariosPanel ? (
        <PanelComentariosIncidente
          panel={comentariosPanel}
          onClose={() => setComentariosPanel(null)}
          showEvidence
        />
      ) : null}

      <ModalRegistrarCaidaEnlace
        open={linkOutageOpen}
        onClose={() => setLinkOutageOpen(false)}
        onCreated={({ incidentId }) => {
          refresh()
          setManageId(incidentId)
        }}
      />
      <ModalTicketManual
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onCreated={(incidentId) => {
          refresh()
          setManageId(incidentId)
        }}
      />

      {ticketRow ? (
        <ModalGenerarTicket
          open
          incidentId={ticketRow.incident_id}
          cid={ticketRow.cid}
          schoolLabel={ticketRow.local_educativo}
          defaultKind="ASIGNACION_LIBRE"
          hasTicket={Boolean(ticketRow.ticket_code)}
          onClose={() => setTicketRow(null)}
          onDone={(id) => {
            setTicketRow(null)
            refresh()
            setManageId(id)
          }}
        />
      ) : null}
    </DisenoApp>
  )
}

function OutageTableRow({
  row,
  now,
  canManage,
  durationSource,
  durationCaption,
  showSelect = false,
  retained = false,
  showEnergy = false,
  selectKey = null,
  selected = false,
  onToggleSelect,
  onToggleReport,
  showGenerateTicket = false,
  showListaOption = false,
  showAmbitoSla = false,
  showComentarios = false,
  pngBusy = false,
  onManage,
  onOpenComentarios,
  onGenerateTicket,
  onDownloadTicketImage,
}: {
  row: OutageRow
  now: number
  canManage: boolean
  durationSource: 'incident' | 'current_down'
  durationCaption: string
  showManagementTag?: boolean
  showSelect?: boolean
  retained?: boolean
  showEnergy?: boolean
  selectKey?: string | null
  selected?: boolean
  onToggleSelect?: (incidentId: number) => void
  onToggleReport?: (key: string) => void
  showGenerateTicket?: boolean
  showListaOption?: boolean
  /** Solo En gestión: Ámbito (urbano/rural) + SLA 08:00–16:00. */
  showAmbitoSla?: boolean
  /** Solo En gestión: Ver detalle / Detalle de evento (hilo completo). */
  showComentarios?: boolean
  pngBusy?: boolean
  onManage: (id: number) => void
  onOpenComentarios?: (kind: 'detalle' | 'evento') => void
  onGenerateTicket?: (row: OutageRow) => void
  onDownloadTicketImage?: (incidentId: number) => void
}) {
  const clock = downClock(row, durationSource)
  const seconds = elapsedSeconds(clock, now)
  const bucket = bucketOf(seconds)
  const isRecentDown = isRecentFullDown(row, now)
  const prtgDuration = row.prtg_down_since_raw?.trim() || null

  const isIntermittent = isPartialRow(row)

  return (
    <tr
      className={`${trClassName} group ${
        isRecentDown
          ? 'bg-red-50/50 dark:bg-red-950/20'
          : isIntermittent
            ? 'bg-amber-50/60 dark:bg-amber-950/20'
            : ''
      }`}
    >
      {showSelect ? (
        <td className={outageTd}>
          {selectKey ? (
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={selected}
              onChange={() => onToggleReport?.(selectKey)}
              aria-label={`Seleccionar CID ${row.cid ?? selectKey}`}
            />
          ) : row.incident_id != null ? (
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={selected}
              onChange={() => onToggleSelect?.(row.incident_id as number)}
              aria-label={`Seleccionar CID ${row.cid ?? row.incident_id}`}
            />
          ) : null}
        </td>
      ) : null}
      <td className={outageTd}>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <div className="flex flex-wrap items-center gap-1">
            <PrtgStatusBadge status={row.estado_prtg} />
            {retained ? (
              <Insignia tone="neutral" className="!text-[10px]" title="Ya no está caído. El filtro lo conserva hasta Limpiar.">
                En el filtro
              </Insignia>
            ) : null}
            {row.is_intermittent_watch ? (
              <Insignia tone="warning" className="!text-[10px]" title="Advertencia PRTG sin ticket; no es caída">
                Intermitente
              </Insignia>
            ) : null}
            {isRecentDown ? (
              <Insignia
                tone="danger"
                className="!text-[10px]"
                title={
                  row.escalated_at
                    ? 'Pasó de parcial a caído hace menos de 30 minutos (aún sin gestión)'
                    : 'Caído hace menos de 30 minutos (aún sin gestión)'
                }
              >
                Reciente
              </Insignia>
            ) : null}
          </div>
          {row.is_link_outage ? (
            <Insignia tone="warning" className="!text-[10px]" title={row.affected_wan_node_label ?? undefined}>
              Enlace {row.affected_wan_node ?? 'parcial'}
            </Insignia>
          ) : null}
        </div>
      </td>
      <td className={`${outageTd} font-medium tabular-nums`}>{row.cid ?? '—'}</td>
      <td className={outageTd}>
        <Truncate title={row.local_educativo} className="font-medium text-slate-900 dark:text-slate-100">
          {row.local_educativo ?? '—'}
        </Truncate>
        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
          {[row.ticket_code, row.codigo_local, row.tecnologia, row.ambito].filter(Boolean).join(' · ') || '—'}
        </span>
      </td>
      <td className={outageTd}>
        <Truncate title={row.provincia}>{row.provincia ?? '—'}</Truncate>
        <span className="flex min-w-0 items-center gap-1">
          <Truncate title={row.distrito} className="text-[11px] text-slate-500 dark:text-slate-400">
            {row.distrito ?? '—'}
          </Truncate>
          <InsigniaDesajusteUbicacion info={row} compact />
        </span>
      </td>
      <td className={`${outageTd} font-semibold tabular-nums text-slate-900 dark:text-slate-100`}>
        {row.tss ?? '—'}
      </td>
      {showEnergy ? (
        <td className={outageTd}>
          <InsigniaEnergia energy={row.energy_type} size="sm" />
        </td>
      ) : null}
      <td className={`${tdDateClassName} !align-top`}>
        <IsoDateTimeCell value={clock} />
      </td>
      <td className={`${outageTd} font-semibold tabular-nums ${DURATION_CLASS[bucket]}`}>
        <span
          className="block truncate whitespace-nowrap"
          title={prtgDuration ? `Fallo por PRTG: ${prtgDuration}` : durationCaption}
        >
          {prtgDuration ?? row.duration_label ?? formatDuration(seconds)}
        </span>
      </td>
      <td className={outageTd}>
        <div className="flex min-w-0 flex-col items-start gap-1">
          {row.has_open_grave_incident ? (
            <Insignia
              tone="danger"
              title="Este colegio tiene una incidencia abierta. El ticket sigue hasta el cierre manual; no se abre otra gestión."
              className="!text-[10px] !font-medium"
            >
              En incidencia
            </Insignia>
          ) : row.is_requirement_case ? (
            <Insignia
              tone="info"
              title="Este ticket es un requerimiento abierto (cola Requerimientos)."
              className="!text-[10px] !font-medium"
            >
              En requerimiento
            </Insignia>
          ) : (
            <>
              {(row.open_requirement_count ?? 0) > 0 || row.has_open_requirement ? (
                <Insignia
                  tone="info"
                  title="Informativo: el colegio tiene requerimiento(s) abierto(s) en otra cola. Esta caída es un ticket nuevo aparte."
                  className="!text-[10px] !font-medium"
                >
                  {(row.open_requirement_count ?? 0) === 1
                    ? 'Tiene 1 requerimiento'
                    : `Tiene ${row.open_requirement_count ?? 1} requerimientos`}
                </Insignia>
              ) : null}
              {row.kept_in_management ||
              (row.reopened_from_management && row.recovery_review_status === 'CONTINUE_MONITORING') ? (
                <Insignia
                  tone="cyan"
                  title="Mantenido en gestión: mismo ticket hasta cierre manual, aunque haya levantamientos o re-caídas."
                  className="!text-[10px] !font-medium"
                >
                  Mantenido en gestión
                </Insignia>
              ) : row.is_intermittent_watch ? (
                <Insignia
                  tone="warning"
                  className="!text-[10px] !font-medium"
                  title="Sin ticket: solo vigilancia del Ping en advertencia"
                >
                  Sin ticket
                </Insignia>
              ) : (
                <FollowupBadge status={row.followup_status} />
              )}
              {showListaOption && row.lista_llee_estado ? (
                <span
                  className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                    LISTA_ESTADO_BADGE[row.lista_llee_estado as ListaLleeEstado] ??
                    'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                  title="Opción Lista (misma columna ESTADO de Lista para reporte)"
                >
                  {row.lista_llee_estado}
                </span>
              ) : null}
            </>
          )}
        </div>
      </td>
      {showAmbitoSla ? (
        <>
          <td className={outageTd}>
            {(() => {
              const label = ambitoLabel(row.ambito)
              if (!label) return <span className="text-slate-400">—</span>
              return (
                <span
                  className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    label === 'Urbano'
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                  }`}
                  title={row.ambito ?? label}
                >
                  {label}
                </span>
              )
            })()}
          </td>
          <td className={`${outageTd} font-semibold tabular-nums text-indigo-700 dark:text-indigo-300`}>
            <span title="Solo horario 08:00–16:00 (menos parada de reloj)">
              {formatSlaConsumed(row.sla_effective_seconds)}
            </span>
          </td>
        </>
      ) : (
        <td className={outageTd}>
          <Truncate title={row.nodo_pop ?? undefined} className="text-[12px] font-medium text-slate-700 dark:text-slate-200">
            {row.nodo_pop?.trim() ? row.nodo_pop : '—'}
          </Truncate>
        </td>
      )}
      <td className="sticky right-0 z-20 overflow-hidden bg-white px-2 py-2 !align-top text-right shadow-[-10px_0_12px_-10px_rgba(15,23,42,0.18)] group-hover:bg-blue-50/80 dark:bg-slate-900 dark:group-hover:bg-slate-800">
        <div className="inline-flex flex-nowrap items-center justify-end gap-1">
          {showComentarios && row.incident_id != null && onOpenComentarios ? (
            <>
              <BotonIcono
                label="Ver detalle (todos los comentarios)"
                onClick={() => onOpenComentarios('detalle')}
                className="!size-8 text-sky-700 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none dark:text-sky-300"
              >
                <MessageSquareText className="h-4 w-4" aria-hidden />
              </BotonIcono>
              <BotonIcono
                label="Detalle de evento"
                onClick={() => onOpenComentarios('evento')}
                className="!size-8 text-violet-700 focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:outline-none dark:text-violet-300"
              >
                <ScrollText className="h-4 w-4" aria-hidden />
              </BotonIcono>
            </>
          ) : null}
          {row.school_id ? (
            <Link
              to={`/history/schools/${row.school_id}`}
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              title="Historial del colegio"
              aria-label="Historial del colegio"
            >
              <History className="h-4 w-4" aria-hidden />
            </Link>
          ) : null}
          {canManage && showGenerateTicket && onGenerateTicket ? (
            <BotonIcono
              label={row.ticket_code ? 'Ticket / evento' : 'Generar ticket'}
              onClick={() => onGenerateTicket(row)}
              className="!size-8 text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:text-indigo-300"
            >
              <Ticket className="h-4 w-4" aria-hidden />
            </BotonIcono>
          ) : null}
          {showGenerateTicket && row.ticket_code && row.incident_id != null && onDownloadTicketImage ? (
            <BotonIcono
              label={`Descargar imagen ${row.ticket_code}`}
              onClick={() => onDownloadTicketImage(row.incident_id as number)}
              disabled={pngBusy}
              className="!size-8 text-teal-700 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none dark:text-teal-300"
            >
              <ImageDown className="h-4 w-4" aria-hidden />
            </BotonIcono>
          ) : null}
          {row.incident_id != null ? (
            <BotonIcono
              label={canManage ? 'Gestionar' : 'Ver detalle'}
              onClick={() => onManage(row.incident_id as number)}
              className="!size-8 text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-blue-300"
            >
              {canManage ? <SquarePen className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </BotonIcono>
          ) : (
            <span
              className="inline-flex h-8 items-center rounded-lg border border-amber-200 bg-amber-50 px-2 text-[10px] font-semibold whitespace-nowrap text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
              title="Sin ticket: vigilancia PRTG"
            >
              Solo aviso
            </span>
          )}
        </div>
      </td>
    </tr>
  )
}
