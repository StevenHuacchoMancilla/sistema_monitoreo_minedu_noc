import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronRight, Clock3, ExternalLink, History, MapPin, Pencil, Phone, Radio, Timer, Trash2, X } from 'lucide-react'
import { endpoints } from '../../../api/endpoints'
import { FollowupBadge, PrtgStatusBadge } from '../../../components/monitoring/InsigniasEstado'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { Boton } from '../../../components/ui/Boton'
import { DialogoConfirmar } from '../../../components/ui/DialogoConfirmar'
import {
  cierreAnteriorLocal,
  conflictoFechaCierre,
  limaDateTimeLocal,
} from '../../../components/ui/DialogoCerrarConFecha'
import { BotonIcono } from '../../../components/ui/BotonIcono'
import { FormField, Select } from '../../../components/ui/ControlesFormulario'
import { ErrorState, LoadingState } from '../../../components/ui/Estados'
import { inputClassName } from '../../../lib/tokensUi'
import { IsoDateTimeCell } from '../../../components/ui/MarcoTablaDatos'
import { formatDateTime, formatDuration } from '../../../lib/fechaHora'
import { useBloqueoScrollCuerpo } from '../../../lib/useBloqueoScrollCuerpo'
import { useAhora } from '../../../lib/useAhora'
import {
  LISTA_ESTADO_BADGE,
  LISTA_ESTADO_OPTIONS,
  type ListaLleeEstado,
  type MineduReason,
} from '../../reports/types/reporteOperativo'
import { incidentCaseFilePath } from '../../history/api/apiHistorial'
import { BotonDictadoVoz } from '../../voice/components/BotonDictadoVoz'
import { PanelAdjuntosEvidencia } from './PanelAdjuntosEvidencia'
import { PanelCaidasPrtgIncidente } from './PanelCaidasPrtgIncidente'
import { PanelInformeVisita } from './PanelInformeVisita'
import { SelectorCausaRaiz } from './SelectorCausaRaiz'
import type { IncidentDetail } from '../../../types/api'

type TabKey = 'summary' | 'management' | 'history' | 'prtg_outages'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'summary', label: 'Resumen' },
  { key: 'management', label: 'Contacto y gestión' },
  { key: 'history', label: 'Historial' },
  { key: 'prtg_outages', label: 'Caídas PRTG' },
]

const TIMELINE_PAGE = 15

const MINEDU_RESULT_OPTIONS: Array<{
  value: MineduReason
  label: string
  hint: string
  selected: string
  radio: string
  dot: string
}> = [
  {
    value: 'CAIDA_ENLACE',
    label: 'Caída de enlace',
    hint: 'Incidencia / para reporte (rojo)',
    selected: 'border-noc-danger/50 bg-[color-mix(in_srgb,var(--color-noc-danger)_16%,var(--color-noc-bg))]',
    radio: 'text-red-600',
    dot: 'bg-red-500',
  },
  {
    value: 'REQUERIMIENTO',
    label: 'Requerimiento',
    hint: 'Pedido o atención · apartado Requerimientos',
    selected: 'border-[#A78BFA]/50 bg-[color-mix(in_srgb,#A78BFA_16%,var(--color-noc-bg))]',
    radio: 'text-violet-500',
    dot: 'bg-violet-500',
  },
  {
    value: 'QUEJA',
    label: 'Queja',
    hint: 'Queja o reclamo del colegio',
    selected: 'border-noc-warning/50 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))]',
    radio: 'text-orange-500',
    dot: 'bg-orange-500',
  },
]

/** Opción de contacto cuando no se habló con nadie del colegio. */
const CONTACT_VIA_DESCARTES = 'DESCARTES' as const
const CONTACT_DESCARTES_LABEL = 'Según descartes realizados'

type ContactSelection = number | '' | typeof CONTACT_VIA_DESCARTES

const panelClass = 'rounded-[8px] border border-noc-border bg-noc-surface p-4'
const panelTitleClass =
  'mb-3 inline-flex items-center gap-1.5 font-display text-[16px] font-semibold tracking-tight text-noc-text'
const textareaClass = `${inputClassName} !h-auto min-h-20 resize-y py-2`

function Panel({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={panelClass}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={panelTitleClass}>
          {icon}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function KeyValue({
  label,
  children,
  truncate = true,
}: {
  label: string
  children: ReactNode
  /** false para fechas/horas (caída, recuperación) que deben verse completas. */
  truncate?: boolean
}) {
  return (
    <div className="min-w-0 bg-noc-surface-2 px-3 py-2.5">
      <dt className="text-[10px] font-semibold tracking-[0.06em] text-noc-muted uppercase">{label}</dt>
      <dd
        className={`mt-0.5 font-mono text-[13px] text-noc-text tabular-nums ${
          truncate ? 'truncate' : 'leading-tight'
        }`}
      >
        {children ?? '—'}
      </dd>
    </div>
  )
}

function durationSeconds(estado: IncidentDetail['estado'], now: number): number | null {
  if (!estado.fecha_caida) return estado.duracion_segundos
  const start = Date.parse(estado.fecha_caida)
  if (Number.isNaN(start)) return estado.duracion_segundos
  const end = estado.recovered_at ? Date.parse(estado.recovered_at) : now
  return Math.max(0, Math.floor((end - start) / 1000))
}

export function ModalGestionIncidente({
  incidentId,
  onClose,
  initialTab = 'summary',
  readOnly = false,
  bulkIncidentIds,
  onApplied,
}: {
  incidentId: number
  onClose: () => void
  initialTab?: TabKey
  readOnly?: boolean
  /** Misma gestión para varias caídas. El ticket sigue siendo uno por colegio. */
  bulkIncidentIds?: number[]
  onApplied?: () => void
}) {
  const bulkIds = (bulkIncidentIds ?? []).filter((id, index, all) => id > 0 && all.indexOf(id) === index)
  const isBulk = bulkIds.length > 1
  const client = useQueryClient()
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const now = useAhora()
  const [tab, setTab] = useState<TabKey>(initialTab)

  const detail = useQuery({
    queryKey: ['incidents', incidentId],
    queryFn: () => endpoints.incidentDetail(incidentId),
  })

  const [scope, setScope] = useState<'' | 'PEXT' | 'PINT'>('')
  const [contactId, setContactId] = useState<ContactSelection>('')
  const [detailText, setDetailText] = useState('')
  const [observation, setObservation] = useState('')
  const [causeGroup, setCauseGroup] = useState('')
  const [causeCode, setCauseCode] = useState('')
  const [causeText, setCauseText] = useState('')
  const [mineduReason, setMineduReason] = useState<'' | MineduReason>('')
  const [listaEstado, setListaEstado] = useState<'' | ListaLleeEstado>('')
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [backdateClose, setBackdateClose] = useState(false)
  const [closeAtValue, setCloseAtValue] = useState('')
  const [closeDateError, setCloseDateError] = useState<string | null>(null)
  const initialClassRef = useRef<{
    minedu: '' | MineduReason
    causeGroup: string
    causeCode: string
  } | null>(null)

  // Hidratar una sola vez: los refetch traen duraciones nuevas y no deben pisar lo que se escribe.
  // Si ya hay gestiones, el detalle queda vacío para escribir comentarios nuevos (hilo de seguimiento).
  const hydrated = useRef(false)
  useEffect(() => {
    if (isBulk) {
      hydrated.current = true
      return
    }
    if (!detail.data || hydrated.current) return
    hydrated.current = true
    const g = detail.data.gestion
    const lastMgmt = detail.data.managements?.[0]
    const hasPrior = (detail.data.managements?.length ?? 0) > 0
    setScope((g.management_scope as '' | 'PEXT' | 'PINT') || '')
    if (
      lastMgmt &&
      !lastMgmt.contact_id &&
      (lastMgmt.contact_role_snapshot === 'DESCARTES' ||
        lastMgmt.contact_name_snapshot === CONTACT_DESCARTES_LABEL)
    ) {
      setContactId(CONTACT_VIA_DESCARTES)
    } else {
      setContactId(g.last_managed_contact_id ?? '')
    }
    setDetailText(hasPrior ? '' : (g.detail_text ?? ''))
    setObservation('')
    const nextGroup = g.root_cause_group_code ?? ''
    const nextCode = g.root_cause_code ?? ''
    const nextMinedu: '' | MineduReason =
      g.minedu_reason === 'CAIDA_ENLACE' ||
      g.minedu_reason === 'REQUERIMIENTO' ||
      g.minedu_reason === 'QUEJA'
        ? g.minedu_reason
        : ''
    setCauseGroup(nextGroup)
    setCauseCode(nextCode)
    setCauseText(g.cause ?? '')
    setMineduReason(nextMinedu)
    const nextLista = (g.lista_llee_estado ?? '') as '' | ListaLleeEstado
    setListaEstado(
      nextLista && (LISTA_ESTADO_OPTIONS as string[]).includes(nextLista) ? nextLista : '',
    )
    initialClassRef.current = {
      minedu: nextMinedu,
      causeGroup: nextGroup,
      causeCode: nextCode,
    }
  }, [detail.data, isBulk])

  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useBloqueoScrollCuerpo(true)

  // Solo al montar: el padre recrea onClose en cada refresco y no debe robar el foco.
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const invalidateOps = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'active' }),
      client.invalidateQueries({ queryKey: ['incidents', 'queue'], refetchType: 'active' }),
      client.invalidateQueries({ queryKey: ['incidents', incidentId], refetchType: 'active' }),
    ])
  }

  const clockStop = useMutation({
    mutationFn: (action: 'start' | 'end') => endpoints.clockStop(incidentId, action),
    onSuccess: async (data) => {
      setSavedMsg(data.sla?.clock_paused ? 'Parada de reloj iniciada' : 'Reloj reanudado')
      client.setQueryData(['incidents', incidentId], data)
      window.setTimeout(() => setSavedMsg(null), 3000)
    },
  })

  const saveListaEstado = useMutation({
    mutationFn: (value: ListaLleeEstado | null) => endpoints.updateListaEstado(incidentId, value),
    onSuccess: async (updated, value) => {
      setListaEstado((updated.lista_estado as ListaLleeEstado | null) ?? value ?? '')
      setSavedMsg(updated.lista_estado ? `Lista: ${updated.lista_estado}` : 'Lista: sin estado')
      client.setQueryData<IncidentDetail>(['incidents', incidentId], (prev) => {
        if (!prev) return prev
        return {
          ...prev,
          gestion: {
            ...prev.gestion,
            lista_llee_estado: updated.lista_estado,
          },
        }
      })
      await client.invalidateQueries({ queryKey: ['reports', 'operational'], refetchType: 'active' })
      window.setTimeout(() => setSavedMsg(null), 2500)
    },
    onError: (err: unknown) => {
      setSavedMsg(err instanceof Error ? err.message : 'No se pudo actualizar la lista.')
      window.setTimeout(() => setSavedMsg(null), 4000)
    },
  })

  const hasPriorManagements = isBulk ? false : (detail.data?.managements?.length ?? 0) > 0
  const followupNote = detailText.trim()
  const classificationChanged = Boolean(
    initialClassRef.current &&
      (mineduReason !== initialClassRef.current.minedu ||
        causeGroup !== initialClassRef.current.causeGroup ||
        causeCode !== initialClassRef.current.causeCode),
  )
  const canSaveGestion = hasPriorManagements
    ? Boolean(followupNote || classificationChanged)
    : Boolean(
        mineduReason ||
          detailText.trim() ||
          observation.trim() ||
          contactId !== '' ||
          causeCode ||
          causeGroup,
      )

  const save = useMutation({
    mutationFn: async () => {
      if (!canSaveGestion) {
        throw new Error(
          hasPriorManagements
            ? 'Escribe un comentario o actualiza resultado / causa raíz'
            : 'Agrega detalle, observación, contacto, causa o razón MINEDU',
        )
      }
      const viaDescartes = contactId === CONTACT_VIA_DESCARTES
      const detailPayload = hasPriorManagements
        ? followupNote ||
          (classificationChanged
            ? `Actualización: ${[
                mineduReason ? MINEDU_RESULT_OPTIONS.find((o) => o.value === mineduReason)?.label : null,
                causeText || causeCode || null,
              ]
                .filter(Boolean)
                .join(' · ')}`
            : '')
        : detailText
      const payload = {
        classification: null,
        scope: scope || null,
        outage_text: null,
        detail: detailPayload || null,
        observation: hasPriorManagements ? null : observation || null,
        contact_id: isBulk || viaDescartes || contactId === '' ? null : Number(contactId),
        contact_via_descartes: viaDescartes,
        root_cause_group_code: causeGroup || null,
        root_cause_code: causeCode || null,
        cause: causeText || null,
        minedu_reason: mineduReason || null,
      }
      if (!isBulk) {
        return endpoints.applyIncidentManagement(incidentId, payload)
      }
      const targets = bulkIds
      let done = 0
      for (let i = 0; i < targets.length; i += 1) {
        const id = targets[i]
        setSavedMsg(`Aplicando ${i + 1} de ${targets.length}…`)
        try {
          await endpoints.applyIncidentManagement(id, payload)
          if (listaEstado) {
            await endpoints.updateListaEstado(id, listaEstado)
          }
          done += 1
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'No se pudo guardar'
          throw new Error(
            done > 0
              ? `Se aplicó a ${done} de ${targets.length}. Falló la siguiente: ${msg}`
              : msg,
          )
        }
      }
      return null
    },
    onSuccess: async (data) => {
      if (isBulk) {
        setSavedMsg(`Gestión aplicada a ${bulkIds.length} caídas. Cada una con su ticket.`)
        setDetailText('')
        setObservation('')
        await invalidateOps()
        await client.invalidateQueries({ queryKey: ['incidents', 'queue'], refetchType: 'active' })
        await client.invalidateQueries({ queryKey: ['reports', 'operational'], refetchType: 'active' })
        onApplied?.()
        window.setTimeout(() => {
          setSavedMsg(null)
          onClose()
        }, 700)
        return
      }
      // Solo cerrar al pasar por primera vez a Incidencias/Requerimientos.
      // Si ya era incidencia, un comentario no debe cerrar el panel.
      const prev = client.getQueryData<IncidentDetail>(['incidents', incidentId])
      const wasIncident = Boolean(prev?.estado?.is_grave_incident)
      const wasRequirement = Boolean(prev?.estado?.is_requirement_case)
      const isIncident = Boolean(data?.estado?.is_grave_incident)
      const isRequirement = Boolean(data?.estado?.is_requirement_case)
      const newlyIncident =
        isIncident &&
        !wasIncident &&
        (mineduReason === 'CAIDA_ENLACE' || mineduReason === 'QUEJA')
      const newlyRequirement = isRequirement && !wasRequirement && mineduReason === 'REQUERIMIENTO'
      const shouldCloseAfterClassify = newlyIncident || newlyRequirement
      setSavedMsg(
        newlyIncident
          ? 'Gestión registrada · pasó a Incidencias'
          : newlyRequirement
            ? 'Gestión registrada · pasó a Requerimientos'
            : hasPriorManagements
              ? classificationChanged && !followupNote
                ? 'Resultado / causa actualizados'
                : 'Comentario de seguimiento agregado'
              : 'Gestión registrada',
      )
      setDetailText('')
      setObservation('')
      const syncedLista = (data?.gestion?.lista_llee_estado ?? '') as '' | ListaLleeEstado
      if (syncedLista && (LISTA_ESTADO_OPTIONS as string[]).includes(syncedLista)) {
        setListaEstado(syncedLista)
      }
      initialClassRef.current = {
        minedu: mineduReason,
        causeGroup,
        causeCode,
      }
      client.setQueryData(['incidents', incidentId], data)
      await invalidateOps()
      await client.invalidateQueries({ queryKey: ['incidents', 'queue'], refetchType: 'active' })
      await client.invalidateQueries({ queryKey: ['reports', 'operational'], refetchType: 'active' })
      if (shouldCloseAfterClassify) {
        window.setTimeout(() => {
          setSavedMsg(null)
          onClose()
        }, 900)
      } else {
        window.setTimeout(() => setSavedMsg(null), 3500)
      }
    },
  })

  const markGrave = useMutation({
    mutationFn: () => endpoints.markIncidentGrave(incidentId, observation || undefined),
    onSuccess: async () => {
      setSavedMsg('Marcado como incidencia grave')
      await invalidateOps()
      window.setTimeout(() => setSavedMsg(null), 3000)
    },
  })

  const closingComment = detailText.trim() || (!hasPriorManagements ? observation.trim() : '')

  const closeTicket = useMutation({
    mutationFn: (payload: { closedAt?: string; comment?: string }) =>
      endpoints.closeIncidentTicket(
        incidentId,
        observation || undefined,
        true,
        payload.closedAt,
        payload.comment,
      ),
    onSuccess: async () => {
      setSavedMsg('Ticket cerrado')
      setConfirmClose(false)
      await invalidateOps()
      window.setTimeout(() => {
        setSavedMsg(null)
        onClose()
      }, 1200)
    },
    onError: (err: unknown) => {
      setConfirmClose(false)
      setCloseDateError(err instanceof Error ? err.message : 'No se pudo cerrar el ticket.')
    },
  })

  const data = detail.data
  const seconds = data ? durationSeconds(data.estado, now) : null
  const recovered = Boolean(data?.estado.recovered_at)

  const modal = (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar panel"
        className="absolute inset-0 cursor-default bg-slate-950/50"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex h-full w-full flex-col border-l border-noc-border bg-noc-bg sm:w-[min(1040px,94vw)]"
      >
        <header className="shrink-0 border-b border-noc-border bg-noc-nav px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="flex flex-wrap items-center gap-2 font-display text-[16px] font-semibold tracking-tight text-noc-text">
                {isBulk ? (
                  `Gestión masiva · ${bulkIds.length} caídas`
                ) : (
                  <>
                    {data?.colegio.cid ? (
                      <span className="rounded-[4px] border border-noc-border bg-noc-surface px-2 py-0.5 font-mono text-[12px] font-medium text-noc-text">
                        CID {data.colegio.cid}
                      </span>
                    ) : null}
                    {data?.colegio.current_sequence != null ? (
                      <span className="rounded-[4px] border border-noc-border bg-noc-surface px-2 py-0.5 font-mono text-[12px] text-noc-muted">
                        TSS {data.colegio.current_sequence}
                      </span>
                    ) : null}
                    <span className="truncate">{data?.colegio.local_educativo || data?.ticket?.ticket_code || `Caso #${incidentId}`}</span>
                    {!data?.ticket?.ticket_code ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] px-2.5 py-0.5 text-[11px] font-medium text-noc-warning">
                        <span className="h-1.5 w-1.5 rounded-full bg-noc-warning" aria-hidden />
                        Sin ticket (se crea al gestionar)
                      </span>
                    ) : (
                      <span className="rounded-[4px] border border-noc-border bg-noc-surface px-2 py-0.5 font-mono text-[11px] text-noc-copper-2">
                        {data.ticket.ticket_code}
                      </span>
                    )}
                  </>
                )}
              </h2>
              {isBulk ? (
                <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">
                  La misma gestión se aplica a todas. Cada colegio conserva su propio ticket.
                </p>
              ) : data ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {data.ticket?.ticket_code && data.colegio.cid ? (
                    <Insignia tone="neutral" title="CID">
                      CID {data.colegio.cid}
                    </Insignia>
                  ) : null}
                  {data.ticket?.ticket_code && data.colegio.current_sequence != null ? (
                    <Insignia tone="neutral" title="TSS · N° colegio">
                      TSS {data.colegio.current_sequence}
                    </Insignia>
                  ) : null}
                  <PrtgStatusBadge status={data.estado.estado_prtg} />
                  {data.ticket?.kind === 'PREVENTIVO' ? (
                    <Insignia tone={data.ticket.status === 'CERRADO' ? 'success' : 'warning'}>
                      Preventivo {data.ticket.status === 'CERRADO' ? 'cerrado' : 'abierto'}
                    </Insignia>
                  ) : (
                    <Insignia tone={recovered ? 'success' : 'danger'} title={recovered ? 'Duración total de la caída' : 'Tiempo caído hasta ahora'}>
                      {recovered ? 'Duró' : 'Caído'} {formatDuration(seconds)}
                    </Insignia>
                  )}
                </div>
              ) : null}
            </div>
            <BotonIcono
              ref={closeRef}
              label="Cerrar"
              onClick={onClose}
              className="rounded-[6px] border border-noc-border bg-noc-surface focus-visible:ring-2 focus-visible:ring-noc-copper focus-visible:outline-none"
            >
              <X className="h-4 w-4" aria-hidden />
            </BotonIcono>
          </div>

          {!isBulk && data ? <SummaryBand data={data} /> : null}

          {!isBulk && data?.sla ? (
            <ClockStopBar
              sla={data.sla}
              disabled={readOnly}
              pending={clockStop.isPending}
              onClock={(action) => clockStop.mutate(action)}
            />
          ) : null}

          {!isBulk ? (
          <div role="tablist" aria-label="Secciones de la incidencia" className="mt-3 flex gap-1 overflow-x-auto border-b border-noc-border">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`${titleId}-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`${titleId}-panel`}
                onClick={() => setTab(t.key)}
                className={`shrink-0 border-b-2 px-3.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-noc-copper focus-visible:outline-none ${
                  tab === t.key
                    ? 'rounded-t-[6px] border-noc-copper-2 bg-noc-copper/10 text-noc-copper-2'
                    : 'border-transparent text-noc-muted hover:text-noc-text'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          ) : null}
        </header>

        <div
          id={`${titleId}-panel`}
          role="tabpanel"
          aria-labelledby={`${titleId}-tab-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          {detail.isLoading ? <LoadingState /> : null}
          {detail.isError ? <ErrorState message={detail.error instanceof Error ? detail.error.message : 'Error'} /> : null}

          {data && tab === 'summary' ? <SummaryTab data={data} /> : null}

          {(data || isBulk) && (isBulk || tab === 'management') ? (
            <div className="space-y-4">
              {isBulk ? (
                <div
                  role="status"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  Se registra la misma gestión en las {bulkIds.length} caídas. El ticket de cada colegio no se
                  comparte: cada CID conserva el suyo.
                </div>
              ) : null}
              {!isBulk && data && (data.estado.has_open_requirement ||
              ((data.estado.open_requirement_count ?? 0) > 0 && !data.estado.is_requirement_case)) ? (
                <div
                  role="status"
                  className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
                >
                  Este colegio tiene{' '}
                  <strong>
                    {(data.estado.open_requirement_count ?? 1) === 1
                      ? '1 requerimiento'
                      : `${data.estado.open_requirement_count} requerimientos`}
                  </strong>{' '}
                  abierto{(data.estado.open_requirement_count ?? 1) === 1 ? '' : 's'} en la cola Requerimientos. Esta
                  caída es un ticket aparte; el requerimiento no se reutiliza.
                </div>
              ) : null}
              {!isBulk && data ? (
              <ContactsPanel
                contacts={data.contactos}
                selectedId={contactId}
                onSelect={(id) => setContactId(id)}
              />
              ) : null}
              {!isBulk && data?.ticket ? (
                <PanelInformeVisita
                  incidentId={incidentId}
                  ticket={data.ticket}
                  schoolName={data.colegio.local_educativo}
                  tss={data.colegio.current_sequence}
                  readOnly={readOnly}
                  onSaved={() => setSavedMsg('Detalle de evento guardado')}
                />
              ) : !isBulk && !readOnly ? (
                <Panel title="Ticket / detalle de evento">
                  <p className="text-[13px] text-slate-600 dark:text-slate-300">
                    Este caso aún no tiene código TGS. Genera el ticket para poder registrar visita técnica (Detalle de evento).
                    El seguimiento normal sigue en gestiones / Detalle.
                  </p>
                </Panel>
              ) : null}
              {!isBulk && data ? (
              <PanelAdjuntosEvidencia
                incidentId={incidentId}
                attachments={data.attachments ?? []}
                readOnly={readOnly}
              />
              ) : null}
              {readOnly ? (
                <Panel title="Gestión">
                  <p className="text-[13px] text-slate-600 dark:text-slate-300">
                    Tu rol solo permite consulta. Las gestiones se registran con ADMIN o NOC_OPERATOR.
                  </p>
                  <div className="mt-3">
                    <RecentManagements managements={data.managements ?? []} />
                  </div>
                </Panel>
              ) : (
                <>
              <Panel
                title="Resultado de gestión"
                action={
                  mineduReason ? (
                    <button
                      type="button"
                      className="text-[12px] font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline dark:hover:text-slate-200"
                      onClick={() => setMineduReason('')}
                    >
                      Quitar
                    </button>
                  ) : null
                }
              >
                <p className="mb-3 text-[12px] text-slate-500">
                  Puedes cambiarlo durante el seguimiento. Caída de enlace y Queja van a Incidencias;
                  Requerimiento va a Requerimientos (también si está en Pendiente de cierre: sale solo al
                  guardar). Si PRTG se restablece y vuelve a caer, se mantiene la etiqueta salvo que cambies
                  este resultado.
                </p>
                <div className="grid gap-2.5" role="radiogroup" aria-label="Razón MINEDU (opcional)">
                  {MINEDU_RESULT_OPTIONS.map((opt) => {
                    const on = mineduReason === opt.value
                    return (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-[6px] border px-3 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-noc-copper ${
                          on
                            ? opt.selected
                            : 'border-noc-border bg-noc-nav hover:border-noc-disabled'
                        }`}
                      >
                        <input
                          type="radio"
                          className={`mt-1 ${opt.radio}`}
                          name={`${titleId}-minedu`}
                          checked={on}
                          onChange={() => setMineduReason(opt.value)}
                          onClick={() => {
                            if (on) setMineduReason('')
                          }}
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-[14px] font-semibold text-noc-text">
                            <span className={`h-2 w-2 rounded-full ${opt.dot}`} aria-hidden />
                            {opt.label}
                          </span>
                          <span className="mt-1 block text-[12px] leading-snug text-noc-muted">{opt.hint}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <FormField
                    label="Opción lista"
                    action={
                      listaEstado ? (
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            LISTA_ESTADO_BADGE[listaEstado] ?? 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {listaEstado}
                        </span>
                      ) : null
                    }
                  >
                    <Select
                      value={listaEstado}
                      disabled={saveListaEstado.isPending}
                      onChange={(e) => {
                        const next = e.target.value as '' | ListaLleeEstado
                        setListaEstado(next)
                        if (!isBulk) saveListaEstado.mutate(next || null)
                      }}
                      aria-label="Estado de Lista para reporte"
                    >
                      <option value="">— Sin estado en lista —</option>
                      {LISTA_ESTADO_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {isBulk
                      ? 'Se aplica a todas las caídas seleccionadas al guardar.'
                      : 'Misma columna ESTADO de Lista para reporte. Se guarda al elegir.'}
                  </p>
                </div>
              </Panel>

              <Panel title="Causa raíz (opcional)">
                <p className="mb-3 text-[12px] text-slate-500">
                  Opcional. En Requerimientos suele ir vacía. Puedes quitarla eligiendo «— Elige el grupo —» y guardar.
                </p>
                <SelectorCausaRaiz
                  groupCode={causeGroup}
                  causeCode={causeCode}
                  onGroupChange={(next) => {
                    setCauseGroup(next)
                    setCauseCode('')
                    setCauseText('')
                    setScope('')
                  }}
                  onCauseChange={(next, row) => {
                    setCauseCode(next)
                    setCauseText(row?.cause ?? '')
                    setScope(row?.attention === 'PEXT' || row?.attention === 'PINT' ? row.attention : '')
                  }}
                />
              </Panel>

              {hasPriorManagements ? (
                <Panel title="Agregar comentario de seguimiento">
                  <p className="mb-3 text-[12px] text-slate-500">
                    Como el tracking anterior: cada día puedes dejar un comentario actualizado. Queda en el
                    historial del caso sin crear ticket nuevo.
                  </p>
                  <FormField
                    label="Comentario"
                    action={
                      <BotonDictadoVoz
                        lang="es-PE"
                        onFinalTranscript={(text) =>
                          setDetailText((prev) => (prev ? `${prev.trim()} ${text}` : text))
                        }
                      />
                    }
                  >
                    <textarea
                      className={textareaClass}
                      value={detailText}
                      onChange={(e) => setDetailText(e.target.value)}
                      placeholder="Ej. Día 2: sin respuesta del colegio / técnico en camino / equipos apagados por horario"
                      rows={4}
                    />
                  </FormField>
                </Panel>
              ) : (
                <Panel title="Detalle de la atención">
                  <div className="grid gap-3">
                    <FormField label="Contacto utilizado">
                      <Select
                        value={contactId === '' ? '' : String(contactId)}
                        onChange={(e) => {
                          const v = e.target.value
                          if (v === '') setContactId('')
                          else if (v === CONTACT_VIA_DESCARTES) setContactId(CONTACT_VIA_DESCARTES)
                          else setContactId(Number(v))
                        }}
                      >
                        <option value="">— Sin seleccionar —</option>
                        <option value={CONTACT_VIA_DESCARTES}>{CONTACT_DESCARTES_LABEL}</option>
                        {!isBulk
                          ? (data?.contactos ?? []).map((c, idx) => (
                          <option key={c.id} value={c.id}>
                            {idx + 1}. {c.nombre ?? 'Sin nombre'} · {c.telefono ?? 's/n'}
                          </option>
                        ))
                          : null}
                      </Select>
                      {isBulk ? (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          En masivo solo se puede dejar vacío o “Según descartes realizados”. El contacto de un colegio no se copia a los demás.
                        </p>
                      ) : null}
                    </FormField>
                    <FormField
                      label="Detalle (reporte)"
                      action={
                        <BotonDictadoVoz
                          lang="es-PE"
                          onFinalTranscript={(text) =>
                            setDetailText((prev) => (prev ? `${prev.trim()} ${text}` : text))
                          }
                        />
                      }
                    >
                      <textarea
                        className={textareaClass}
                        value={detailText}
                        onChange={(e) => setDetailText(e.target.value)}
                        placeholder="Ej. Equipos encendidos / sin internet / queja de usuario"
                      />
                    </FormField>
                    <FormField
                      label="Observación adicional"
                      action={
                        <BotonDictadoVoz
                          lang="es-PE"
                          onFinalTranscript={(text) =>
                            setObservation((prev) => (prev ? `${prev.trim()} ${text}` : text))
                          }
                        />
                      }
                    >
                      <textarea
                        className={textareaClass}
                        value={observation}
                        onChange={(e) => setObservation(e.target.value)}
                        placeholder="Opcional · queda en historial"
                      />
                    </FormField>
                  </div>
                </Panel>
              )}
              {!isBulk && data ? (
                <RecentManagements
                  incidentId={incidentId}
                  managements={data.managements ?? []}
                  canEdit
                  onChanged={() => {
                    void client.invalidateQueries({ queryKey: ['incidents', incidentId] })
                    void client.invalidateQueries({ queryKey: ['incidents', 'queue'], refetchType: 'active' })
                  }}
                />
              ) : null}
                </>
              )}
            </div>
          ) : null}

          {data && tab === 'history' ? <HistoryTab data={data} incidentId={incidentId} onNavigate={onClose} /> : null}

          {data && tab === 'prtg_outages' ? (
            <PanelCaidasPrtgIncidente
              incidentId={incidentId}
              cid={data.colegio.cid}
              tss={data.colegio.current_sequence}
            />
          ) : null}
        </div>

        <footer className="shrink-0 border-t border-noc-border bg-noc-nav px-5 py-3">
          {!readOnly && !isBulk ? (
            <div className="mb-3 rounded-[8px] border border-noc-border bg-noc-surface px-3 py-2.5">
              <label className="flex cursor-pointer items-start gap-2 text-[13px] text-slate-800 dark:text-slate-100">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-sky-600"
                  checked={backdateClose}
                  disabled={closeTicket.isPending}
                  onChange={(event) => {
                    setBackdateClose(event.target.checked)
                    setCloseDateError(null)
                    if (!event.target.checked) setCloseAtValue('')
                  }}
                />
                <span>¿Desea cerrar con una fecha anterior?</span>
              </label>
              {backdateClose ? (
                <label className="mt-2 block text-[12px] text-slate-500 dark:text-slate-400">
                  Fecha y hora de cierre
                  <input
                    type="datetime-local"
                    className="mt-1 w-full max-w-xs rounded-[6px] border border-noc-border bg-noc-nav px-2.5 py-1.5 font-mono text-[12px] text-noc-text"
                    value={closeAtValue}
                    max={limaDateTimeLocal()}
                    disabled={closeTicket.isPending}
                    onChange={(event) => {
                      setCloseAtValue(event.target.value)
                      setCloseDateError(null)
                    }}
                  />
                  <span className="mt-1 block">
                    Esa hora queda en el cierre. Si escribes un comentario, se guarda con esa fecha. Si el cuadro está vacío, se actualiza la fecha del último comentario. No puede ser anterior a los demás comentarios ni posterior a ahora.
                  </span>
                </label>
              ) : null}
              {closeDateError ? (
                <p className="mt-2 text-[12px] font-medium text-red-700 dark:text-red-400">{closeDateError}</p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="mr-auto min-w-0 text-[12px] font-medium" aria-live="polite">
            {savedMsg ? <span className="text-emerald-700 dark:text-emerald-400">{savedMsg}</span> : null}
            {save.isError ? (
              <span className="text-red-700 dark:text-red-400">
                {save.error instanceof Error ? save.error.message : 'Error al guardar'}
              </span>
            ) : null}
            {!savedMsg && !save.isError && !canSaveGestion ? (
              <span className="text-slate-500 dark:text-slate-400">
                {hasPriorManagements
                  ? 'Escribe un comentario o cambia resultado / causa raíz para guardar.'
                  : 'Agrega un mensaje, contacto o causa para guardar. La razón MINEDU es opcional.'}
              </span>
            ) : null}
          </div>
          <Boton variant="secondary" onClick={onClose}>
            {readOnly ? 'Cerrar' : 'Cancelar'}
          </Boton>
          {!readOnly ? (
            <>
              {!isBulk && !data?.estado?.is_grave_incident ? (
                <Boton
                  variant="secondary"
                  disabled={!data || markGrave.isPending}
                  loading={markGrave.isPending}
                  onClick={() => markGrave.mutate()}
                  title="Pasa el caso al apartado Incidencias"
                >
                  Pasar a incidencia
                </Boton>
              ) : null}
              {!isBulk ? (
              <Boton
                variant="secondary"
                disabled={!data || closeTicket.isPending}
                loading={closeTicket.isPending}
                onClick={() => {
                  setCloseDateError(null)
                  let closedAt: string | undefined
                  try {
                    closedAt = cierreAnteriorLocal(backdateClose, closeAtValue)
                  } catch (err: unknown) {
                    setCloseDateError(err instanceof Error ? err.message : 'Revisa la fecha de cierre.')
                    return
                  }
                  if (closedAt) {
                    const conflict = conflictoFechaCierre(data?.managements ?? [], closedAt, closingComment)
                    if (conflict) {
                      setCloseDateError(conflict)
                      return
                    }
                  }
                  setConfirmClose(true)
                }}
              >
                Cerrar ticket
              </Boton>
              ) : null}
              <Boton
                variant="primary"
                disabled={(isBulk ? false : !data) || !canSaveGestion}
                loading={save.isPending}
                onClick={() => save.mutate()}
              >
                {isBulk
                  ? `Guardar gestión en ${bulkIds.length} caídas`
                  : data?.estado?.followup_status === 'PENDIENTE_CIERRE' &&
                (mineduReason === 'CAIDA_ENLACE' || mineduReason === 'QUEJA')
                  ? 'Guardar y pasar a Incidencias'
                  : data?.estado?.followup_status === 'PENDIENTE_CIERRE' &&
                      mineduReason === 'REQUERIMIENTO'
                    ? 'Guardar y pasar a Requerimientos'
                    : hasPriorManagements
                      ? classificationChanged && !followupNote
                        ? 'Actualizar gestión'
                        : 'Agregar comentario'
                      : 'Guardar gestión'}
              </Boton>
            </>
          ) : null}
          </div>
        </footer>
      </div>
    </div>
  )

  return (
    <>
      {createPortal(modal, document.body)}
      <DialogoConfirmar
        open={confirmClose}
        title="Cerrar ticket"
        description={
          `${
            data
              ? `Se cerrará el caso${data.colegio?.cid ? ` CID ${data.colegio.cid}` : ''}${
                  data.colegio?.current_sequence != null ? ` · TSS ${data.colegio.current_sequence}` : ''
                }${data.colegio?.local_educativo ? ` · ${data.colegio.local_educativo}` : ''}.`
              : 'Se cerrará el seguimiento operativo de este caso.'
          } ${
            backdateClose && closeAtValue
              ? `La fecha de cierre será ${closeAtValue.replace('T', ' ')}. ${
                  closingComment
                    ? 'El comentario escrito se registra con esa fecha.'
                    : 'El último comentario pasa a esa fecha.'
                }`
              : 'Se cierra con la hora actual.'
          }`
        }
        confirmLabel="Cerrar ticket"
        cancelLabel="Cancelar"
        tone="danger"
        loading={closeTicket.isPending}
        onClose={() => {
          if (!closeTicket.isPending) setConfirmClose(false)
        }}
        onConfirm={() => {
          let closedAt: string | undefined
          try {
            closedAt = cierreAnteriorLocal(backdateClose, closeAtValue)
          } catch (err: unknown) {
            setConfirmClose(false)
            setCloseDateError(err instanceof Error ? err.message : 'Revisa la fecha de cierre.')
            return
          }
          closeTicket.mutate({ closedAt, comment: closingComment || undefined })
        }}
      />
    </>
  )
}

function limaYmd(ms: number): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { y: pick('year'), m: pick('month'), d: pick('day') }
}

/** Segundos entre las 08:00 y las 16:00, hora de Lima. */
function businessSeconds(startMs: number, endMs: number): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0
  const endDay = limaYmd(endMs)
  let { y, m, d } = limaYmd(startMs)
  let total = 0
  for (let guard = 0; guard < 400; guard += 1) {
    const midnight = Date.UTC(y, m - 1, d, 5, 0, 0)
    const open = midnight + 8 * 3_600_000
    const close = midnight + 16 * 3_600_000
    const segStart = Math.max(startMs, open)
    const segEnd = Math.min(endMs, close)
    if (segEnd > segStart) total += segEnd - segStart
    if (y === endDay.y && m === endDay.m && d === endDay.d) break
    const next = new Date(Date.UTC(y, m - 1, d + 1))
    y = next.getUTCFullYear()
    m = next.getUTCMonth() + 1
    d = next.getUTCDate()
  }
  return Math.floor(total / 1000)
}

function liveClock(sla: NonNullable<IncidentDetail['sla']>, now: number) {
  const started = sla.started_at ? Date.parse(sla.started_at) : Number.NaN
  const recovered = sla.recovered_at ? Date.parse(sla.recovered_at) : Number.NaN
  const end = Number.isFinite(recovered) ? recovered : now
  const total = Number.isFinite(started) ? Math.max(0, Math.floor((end - started) / 1000)) : sla.incident_elapsed_seconds
  const pauses = sla.pauses ?? []
  let pauseBusiness = 0
  for (const pause of pauses) {
    const from = Date.parse(pause.started_at)
    const to = pause.ended_at ? Date.parse(pause.ended_at) : now
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue
    pauseBusiness += businessSeconds(from, to)
  }
  const effective = Number.isFinite(started)
    ? Math.max(0, businessSeconds(started, end) - pauseBusiness)
    : sla.incident_effective_seconds
  const others = sla.applies ? sla.used_seconds - sla.incident_net_seconds : sla.used_seconds
  const used = sla.applies ? Math.max(0, others) + effective : sla.used_seconds
  return {
    total,
    effective,
    pause: pauseBusiness,
    remaining: sla.monthly_cap_seconds - used,
  }
}

function ClockMetric({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="min-w-0 rounded-[6px] border border-noc-border bg-noc-surface px-3.5 py-2.5">
      <p className="text-[10px] font-semibold tracking-[0.06em] text-noc-muted uppercase">{label}</p>
      <p className={`mt-1 truncate font-mono text-[16px] font-medium tabular-nums ${accent ?? 'text-noc-text'}`}>
        {value}
      </p>
    </div>
  )
}

function ClockStopBar({
  sla,
  disabled,
  pending,
  onClock,
}: {
  sla: NonNullable<IncidentDetail['sla']>
  disabled: boolean
  pending: boolean
  onClock: (action: 'start' | 'end') => void
}) {
  const now = useAhora(1000)
  const live = liveClock(sla, now)
  const paused = Boolean(sla.clock_paused)

  return (
    <section
      className={`mt-3 overflow-hidden rounded-[8px] border bg-noc-nav p-4 ${
        paused ? 'border-noc-warning/40' : 'border-noc-border'
      }`}
    >
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-stretch sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium tracking-[0.06em] text-noc-text uppercase">
              <Timer className="h-3.5 w-3.5" aria-hidden />
              Parada de reloj
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-noc-success/30 bg-[color-mix(in_srgb,var(--color-noc-success)_16%,var(--color-noc-bg))] px-2.5 py-0.5 text-[11px] font-medium text-noc-success">
              <span className="h-1.5 w-1.5 rounded-full bg-noc-success" aria-hidden />
              Reloj corriendo
            </span>
            {paused ? (
              <span className="rounded-full bg-amber-200/90 px-2 py-0.5 text-[10px] font-bold text-amber-950 dark:bg-amber-500/25 dark:text-amber-200">
                Parada activa
              </span>
            ) : null}
            {sla.applies ? (
              <span
                className={`ml-auto text-[12px] font-semibold tabular-nums ${
                  live.remaining < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                SLA mes {formatClock(live.remaining)}
                {sla.zone_label ? ` · ${sla.zone_label}` : ''}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <ClockMetric label="Total 24 h" value={formatClock(live.total)} />
            <ClockMetric label="Efectiva 8:00–16:00" value={formatClock(live.effective)} />
            <ClockMetric
              label="Parada de este ticket"
              value={formatClock(live.pause)}
              accent={paused || live.pause > 0 ? 'text-amber-800 dark:text-amber-300' : undefined}
            />
          </div>
          <p className="mt-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            {sla.applies
              ? 'El reloj no se detiene. La parada se resta solo de las horas 08:00–16:00 de esta caída. El mes suma ese resultado, no la parada del colegio.'
              : 'Este caso no consume el SLA mensual del colegio.'}
          </p>
        </div>
        {!disabled ? (
          <div className="flex shrink-0 items-center sm:pl-2">
            <Boton
              type="button"
              size="sm"
              variant={paused ? 'secondary' : 'primary'}
              loading={pending}
              className="w-full sm:w-auto"
              onClick={() => onClock(paused ? 'end' : 'start')}
            >
              <Timer className="h-4 w-4" aria-hidden />
              {paused ? 'Cerrar parada' : 'Iniciar parada'}
            </Boton>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function formatClock(seconds: number): string {
  const sign = seconds < 0 ? '−' : ''
  const total = Math.abs(Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `${sign}${hours} h ${String(minutes).padStart(2, '0')} min ${String(secs).padStart(2, '0')} s`
}

function AmbitoValue({ ambito }: { ambito?: string | null }) {
  const value = (ambito ?? '').trim().toUpperCase()
  if (value.includes('URBAN')) {
    return (
      <span className="inline-flex rounded-[4px] border border-noc-info/30 bg-[color-mix(in_srgb,var(--color-noc-info)_16%,var(--color-noc-bg))] px-2 py-0.5 text-[12px] font-medium text-noc-info">
        Urbana
      </span>
    )
  }
  if (value.includes('RURAL')) {
    return (
      <span className="inline-flex rounded-[4px] border border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] px-2 py-0.5 text-[12px] font-medium text-noc-warning">
        Rural
      </span>
    )
  }
  return <span className="text-slate-400">Sin ámbito</span>
}

function EnergyValue({ energy }: { energy?: string | null }) {
  const value = (energy ?? '').trim().toUpperCase()
  if (value.includes('PANEL') || value.includes('SOLAR')) {
    return (
      <span
        className="inline-flex rounded-[4px] border border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] px-2 py-0.5 text-[12px] font-medium text-noc-warning"
        title={energy ?? 'Panel solar'}
      >
        Panel solar
      </span>
    )
  }
  if (value.includes('RED')) {
    return (
      <span
        className="inline-flex rounded-[4px] border border-noc-success/30 bg-[color-mix(in_srgb,var(--color-noc-success)_16%,var(--color-noc-bg))] px-2 py-0.5 text-[12px] font-medium text-noc-success"
        title={energy ?? 'Red pública'}
      >
        Red pública
      </span>
    )
  }
  if (value !== '') {
    return <span className="text-[12px] font-semibold text-slate-800 dark:text-slate-100">{energy}</span>
  }
  return <span className="text-slate-400">Sin energía</span>
}

function SummaryBand({ data }: { data: IncidentDetail }) {
  const reincidencia = data.antecedentes.reincidencia
  return (
    <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-noc-border bg-noc-border sm:grid-cols-3 xl:grid-cols-[minmax(7.5rem,1.15fr)_minmax(7.5rem,1.15fr)_repeat(5,minmax(0,1fr))]">
      <KeyValue label="Caída" truncate={false}>
        <IsoDateTimeCell value={data.estado.fecha_caida} />
      </KeyValue>
      <KeyValue label={data.estado.recovered_at ? 'Recuperado' : 'Último check'} truncate={false}>
        <IsoDateTimeCell
          value={data.estado.recovered_at ?? data.estado.ultima_comprobacion}
          dateClassName={
            data.estado.recovered_at
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-900 dark:text-slate-100'
          }
        />
      </KeyValue>
      <KeyValue label="Seguimiento">
        <FollowupBadge status={data.estado.followup_status} />
      </KeyValue>
      <KeyValue label="Tecnología">{data.colegio.tecnologia ?? '—'}</KeyValue>
      <KeyValue label="Ámbito">
        <AmbitoValue ambito={data.colegio.ambito} />
      </KeyValue>
      <KeyValue label="Energía">
        <EnergyValue energy={data.colegio.energy_type} />
      </KeyValue>
      <KeyValue label="Reincidencia">
        {reincidencia && reincidencia.total > 1 ? (
          <span title={reincidencia.label}>
            {reincidencia.numero} de {reincidencia.total}
          </span>
        ) : (
          'Primera caída'
        )}
      </KeyValue>
    </dl>
  )
}

function SummaryTab({ data }: { data: IncidentDetail }) {
  const c = data.colegio
  const prtgProvince = c.prtg_province ?? c.provincia
  const prtgDistrict = c.prtg_district ?? c.distrito
  const hasAdmin = Boolean(c.admin_provincia || c.admin_distrito)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title="Ubicación"
        icon={<MapPin className="h-4 w-4 text-slate-500" aria-hidden />}
        action={
          hasAdmin && !c.location_mismatch ? (
            <Insignia tone="success" title="La jerarquía PRTG coincide con la ficha administrativa">
              <Check className="h-3 w-3" aria-hidden /> Coincide
            </Insignia>
          ) : null
        }
      >
        {c.location_mismatch ? (
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/30">
            <dl className="space-y-1.5">
              <p className="text-[11px] font-semibold text-amber-800 uppercase dark:text-amber-300">PRTG (operativo)</p>
              <KeyValue label="Provincia">{prtgProvince}</KeyValue>
              <KeyValue label="Distrito">{prtgDistrict}</KeyValue>
            </dl>
            <dl className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600 uppercase dark:text-slate-400">Ficha administrativa</p>
              <KeyValue label="Provincia">{c.admin_provincia}</KeyValue>
              <KeyValue label="Distrito">{c.admin_distrito}</KeyValue>
            </dl>
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-3">
            <KeyValue label="Provincia">{prtgProvince}</KeyValue>
            <KeyValue label="Distrito">{prtgDistrict}</KeyValue>
          </dl>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <KeyValue label="Código local">{c.codigo_local}</KeyValue>
          <KeyValue label="Centro poblado">{c.centro_poblado}</KeyValue>
          <KeyValue label="Ámbito">
            <AmbitoValue ambito={c.ambito} />
          </KeyValue>
          <KeyValue label="Energía">
            <EnergyValue energy={c.energy_type} />
          </KeyValue>
        </dl>
      </Panel>

      <Panel title="Estado PRTG" icon={<Radio className="h-4 w-4 text-slate-500" aria-hidden />}>
        <dl className="grid grid-cols-2 gap-3">
          <KeyValue label="Estado">
            <PrtgStatusBadge status={data.estado.estado_prtg} />
          </KeyValue>
          <KeyValue label="Último check" truncate={false}>
            <IsoDateTimeCell value={data.estado.ultima_comprobacion} />
          </KeyValue>
          <KeyValue label="Sensor PRTG">{data.estado.prtg_sensor_objid ?? '—'}</KeyValue>
          <KeyValue label="Nodo / POP">{c.nodo_pop}</KeyValue>
        </dl>
        {data.estado.estado_prtg_text ? (
          <p className="mt-3 truncate text-[12px] text-slate-500 dark:text-slate-400" title={data.estado.estado_prtg_text}>
            {data.estado.estado_prtg_text}
          </p>
        ) : null}
      </Panel>

      {c.ip_publica || c.ip_loopback || c.capacidad_mbps ? (
        <Panel title="Red">
          <dl className="grid grid-cols-3 gap-3">
            {c.ip_publica ? <KeyValue label="IP pública">{c.ip_publica}</KeyValue> : null}
            {c.ip_loopback ? <KeyValue label="Loopback">{c.ip_loopback}</KeyValue> : null}
            {c.capacidad_mbps ? <KeyValue label="Capacidad">{`${c.capacidad_mbps} Mbps`}</KeyValue> : null}
          </dl>
        </Panel>
      ) : null}

    </div>
  )
}

function ContactsPanel({
  contacts,
  selectedId,
  onSelect,
}: {
  contacts: IncidentDetail['contactos']
  selectedId?: ContactSelection
  onSelect?: (id: number) => void
}) {
  return (
    <Panel title="Contactos del local" icon={<Phone className="h-4 w-4 text-slate-500" aria-hidden />}>
      {contacts.length === 0 ? (
        <p className="text-[13px] text-slate-500 dark:text-slate-400">Sin contactos registrados.</p>
      ) : (
        <ul className="grid gap-2">
          {contacts.map((c, idx) => {
            const selected = selectedId === c.id
            return (
              <li
                key={c.id}
                className={`flex items-center justify-between gap-3 rounded-[6px] border p-3 ${
                  selected ? 'border-noc-copper-2/40 bg-noc-copper/10' : 'border-noc-border bg-noc-nav'
                }`}
              >
                <button type="button" onClick={() => onSelect?.(c.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-noc-border bg-noc-surface font-mono text-[12px] text-noc-copper-2">
                    {idx + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-noc-text">{c.nombre ?? '—'}</span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className="rounded-[4px] border border-noc-border bg-noc-surface px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-noc-muted uppercase">
                        {c.cargo ?? 'Sin cargo'}
                      </span>
                      <span className="font-mono text-[12px] text-noc-copper-2 tabular-nums">{c.telefono ?? 'Sin teléfono'}</span>
                    </span>
                  </span>
                </button>
                <span className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    className="rounded-[6px] border border-noc-border bg-noc-surface px-2.5 py-1.5 text-[12px] text-noc-muted hover:text-noc-text"
                    onClick={() => {
                      if (c.telefono) void navigator.clipboard.writeText(c.telefono)
                    }}
                  >
                    Copiar
                  </button>
                  <button
                    type="button"
                    className={`rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium ${
                      selected
                        ? 'bg-noc-copper text-white'
                        : 'border border-noc-border bg-noc-surface text-noc-text hover:border-noc-disabled'
                    }`}
                    onClick={() => onSelect?.(c.id)}
                  >
                    Seleccionar
                  </button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

function stripGestionPrefix(text: string): string {
  return text
    .replace(/^Actualización:\s*/iu, '')
    .replace(/^(Caída de enlace|Queja|Requerimiento|Gestión)[^\n]*·\s*/iu, '')
    .trim()
}

function RecentManagements({
  managements,
  incidentId,
  canEdit = false,
  onChanged,
}: {
  managements: NonNullable<IncidentDetail['managements']>
  incidentId?: number
  canEdit?: boolean
  onChanged?: () => void
}) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const comments = managements
    .map((m) => {
      const source = String(m.detail || m.observation || '').trim()
      if (!source || /^Actualización:\s*/iu.test(source)) return null
      const text = stripGestionPrefix(source)
      if (!text || m.id == null) return null
      return {
        id: m.id,
        at: m.created_at,
        by: m.created_by_name,
        text,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry != null)

  const saveEdit = (id: number) => {
    if (!incidentId) return
    const text = draft.trim()
    if (!text) {
      setError('El comentario no puede quedar vacío.')
      return
    }
    setBusyId(id)
    setError(null)
    void endpoints
      .updateIncidentManagement(incidentId, id, text)
      .then(() => {
        setEditingId(null)
        setDraft('')
        onChanged?.()
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo guardar el comentario.')
      })
      .finally(() => setBusyId(null))
  }

  const remove = (id: number) => {
    if (!incidentId) return
    setBusyId(id)
    setError(null)
    void endpoints
      .deleteIncidentManagement(incidentId, id)
      .then(() => {
        setDeleteId(null)
        if (editingId === id) {
          setEditingId(null)
          setDraft('')
        }
        onChanged?.()
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo borrar el comentario.')
      })
      .finally(() => setBusyId(null))
  }

  if (comments.length === 0) {
    return (
      <p className="px-1 text-[12px] text-slate-500 dark:text-slate-400">
        Aún no hay comentarios de seguimiento. Escribe el detalle u observación y guarda (la razón MINEDU es opcional).
      </p>
    )
  }

  const pendingDelete = comments.find((comment) => comment.id === deleteId) ?? null

  return (
    <Panel title={`Historial de seguimiento (${comments.length})`}>
      <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">
        Solo comentarios del operador. Los cambios de estado quedan en el expediente del ticket.
      </p>
      {error ? <p className="mb-2 text-[12px] font-semibold text-red-600">{error}</p> : null}
      <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {comments.map((m) => (
          <li key={m.id} className="rounded-lg border border-slate-200 px-3 py-2 text-[12px] dark:border-slate-700">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-500 tabular-nums">{formatDateTime(m.at)}</span>
                {m.by ? <span className="text-slate-500">· {m.by}</span> : null}
              </div>
              {canEdit && editingId !== m.id ? (
                <div className="flex shrink-0 items-center gap-1">
                  <BotonIcono
                    label="Editar comentario"
                    className="!size-7 text-blue-700 dark:text-blue-300"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setEditingId(m.id)
                      setDraft(m.text)
                      setError(null)
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                  </BotonIcono>
                  <BotonIcono
                    label="Borrar comentario"
                    className="!size-7 text-red-600 dark:text-red-400"
                    disabled={busyId === m.id}
                    onClick={() => setDeleteId(m.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </BotonIcono>
                </div>
              ) : null}
            </div>
            {editingId === m.id ? (
              <div className="mt-2 space-y-2">
                <textarea
                  className={textareaClass}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={busyId === m.id}
                />
                <div className="flex justify-end gap-2">
                  <Boton
                    type="button"
                    variant="ghost"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setEditingId(null)
                      setDraft('')
                    }}
                  >
                    Cancelar
                  </Boton>
                  <Boton type="button" disabled={busyId === m.id} onClick={() => saveEdit(m.id)}>
                    Guardar
                  </Boton>
                </div>
              </div>
            ) : (
              <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-300">{m.text}</p>
            )}
          </li>
        ))}
      </ul>
      <DialogoConfirmar
        open={pendingDelete !== null}
        title="Borrar comentario"
        description={pendingDelete ? `Se elimina el comentario de ${pendingDelete.by || 'este seguimiento'}.` : undefined}
        confirmLabel="Borrar"
        tone="danger"
        loading={busyId !== null && busyId === deleteId}
        onClose={() => {
          if (busyId === null) setDeleteId(null)
        }}
        onConfirm={() => {
          if (deleteId != null) remove(deleteId)
        }}
      />
    </Panel>
  )
}

function HistoryTab({
  data,
  incidentId,
  onNavigate,
}: {
  data: IncidentDetail
  incidentId: number
  onNavigate: () => void
}) {
  const [visible, setVisible] = useState(TIMELINE_PAGE)
  const events = useMemo(() => data.timeline ?? [], [data.timeline])
  const previous = data.historial.filter((h) => !h.es_actual).slice(0, 12)
  const totalPrev = Math.max(0, data.antecedentes.incidencias_registradas - 1)
  const lastMotivo = data.ultima_caida_motivo ?? null

  return (
    <div className="space-y-4">
      <PanelAdjuntosEvidencia
        incidentId={incidentId}
        attachments={data.attachments ?? []}
        readOnly
      />

      <Panel
        title="Último motivo (caída anterior)"
        icon={<Radio className="h-4 w-4 text-slate-500" aria-hidden />}
        action={
          lastMotivo ? (
            <Link
              to={incidentCaseFilePath(lastMotivo.incident_id)}
              onClick={onNavigate}
              className="text-[12px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
            >
              Ver expediente
            </Link>
          ) : null
        }
      >
        {!lastMotivo ? (
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            No hay caída anterior en este CID para tomar como referencia.
          </p>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Referencia de la caída previa
              {lastMotivo.started_at ? ` · ${formatDateTime(lastMotivo.started_at)}` : ''}
              {lastMotivo.recovered_at ? ` → ${formatDateTime(lastMotivo.recovered_at)}` : ''}.
            </p>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950/60">
                <dt className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Código causa raíz
                </dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {lastMotivo.root_cause_code || '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950/60 sm:col-span-1">
                <dt className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Descripción causa raíz
                </dt>
                <dd className="mt-0.5 text-[13px] font-medium text-slate-800 dark:text-slate-200">
                  {lastMotivo.root_cause_label || '—'}
                </dd>
              </div>
            </dl>
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950/50">
              <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                Comentario operador NOC
                {lastMotivo.operador ? ` · ${lastMotivo.operador}` : ''}
                {lastMotivo.gestionado_at ? ` · ${formatDateTime(lastMotivo.gestionado_at)}` : ''}
              </p>
              <p className="mt-1 text-[13px] leading-snug whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                {lastMotivo.comentario || 'Sin comentario registrado en la caída anterior.'}
              </p>
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title="Línea de tiempo"
        icon={<History className="h-4 w-4 text-slate-500" aria-hidden />}
        action={
          <Link
            to={incidentCaseFilePath(incidentId)}
            onClick={onNavigate}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-blue-300"
          >
            Expediente completo <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        }
      >
        {events.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-950/60">
            <Clock3 className="mb-2 h-8 w-8 text-slate-400 dark:text-slate-500" aria-hidden />
            <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">Sin eventos aún</p>
            <p className="mt-1 max-w-sm text-[12px] text-slate-500 dark:text-slate-400">
              Aquí aparecerán gestiones, cambios de estado y notas cuando se registren en esta caída.
            </p>
          </div>
        ) : (
          <ol className="relative space-y-0 border-l-2 border-slate-200 pl-5 dark:border-slate-700">
            {events.slice(0, visible).map((e, idx) => (
              <li key={e.id} className={`relative ${idx === 0 ? 'pt-0' : 'pt-3'}`}>
                <span
                  className={`absolute top-1.5 -left-[27px] h-3 w-3 rounded-full ring-4 ring-white dark:ring-slate-900 ${
                    idx === 0 ? 'bg-blue-500' : 'bg-slate-400 dark:bg-slate-500'
                  }`}
                />
                <article className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950/50">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px]">
                    <time className="font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateTime(e.at)}
                    </time>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{e.title}</span>
                    {e.actor ? <span className="text-slate-500 dark:text-slate-400">· {e.actor}</span> : null}
                  </div>
                  {e.detail ? (
                    <p className="mt-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">{e.detail}</p>
                  ) : null}
                </article>
              </li>
            ))}
          </ol>
        )}
        {events.length > visible ? (
          <Boton size="sm" variant="ghost" className="mt-3" onClick={() => setVisible((v) => v + TIMELINE_PAGE)}>
            Ver {Math.min(TIMELINE_PAGE, events.length - visible)} más
          </Boton>
        ) : null}
      </Panel>

      <Panel
        title={`Caídas anteriores (${totalPrev})`}
        icon={<Radio className="h-4 w-4 text-slate-500" aria-hidden />}
        action={
          data.colegio.school_id ? (
            <Link
              to={`/history/schools/${data.colegio.school_id}`}
              onClick={onNavigate}
              className="text-[12px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
            >
              Ver todas
            </Link>
          ) : null
        }
      >
        {previous.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center dark:border-slate-700 dark:bg-slate-950/60">
            <p className="text-[13px] text-slate-500 dark:text-slate-400">No hay caídas anteriores para este CID.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {previous.map((h) => {
              const active = h.status === 'ACTIVA'
              return (
                <li key={h.id}>
                  <Link
                    to={incidentCaseFilePath(h.id)}
                    onClick={onNavigate}
                    className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:border-blue-300 hover:bg-blue-50/50 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-500/50 dark:hover:bg-blue-950/20"
                  >
                    <span
                      className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        active ? 'bg-red-500' : 'bg-emerald-500'
                      }`}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatDateTime(h.started_at)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            active
                              ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {active ? 'Activa' : 'Recuperada'}
                        </span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3 w-3" aria-hidden />
                          {h.duracion ?? 'Sin duración'}
                        </span>
                        {h.recovered_at ? <span>Hasta {formatDateTime(h.recovered_at)}</span> : null}
                        {h.followup_status ? <FollowupBadge status={h.followup_status} /> : null}
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-blue-600 dark:group-hover:text-blue-300"
                      aria-hidden
                    />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {previous.length > 0 && totalPrev > previous.length ? (
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            Mostrando {previous.length} de {totalPrev}. Usa “Ver todas” para el historial del colegio.
          </p>
        ) : null}
      </Panel>
    </div>
  )
}
