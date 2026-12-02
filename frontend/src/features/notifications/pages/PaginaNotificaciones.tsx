import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCircle2, Gauge, Wrench } from 'lucide-react'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { EncabezadoPagina } from '../../../components/ui/EncabezadoPagina'
import { Boton } from '../../../components/ui/Boton'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { ErrorState, LoadingState } from '../../../components/ui/Estados'
import { endpoints } from '../../../api/endpoints'
import { useAuth } from '../../auth/context/ContextoAuth'
import { ModalGestionIncidente } from '../../incidents/components/ModalGestionIncidente'
import { useAlertasOperativas } from '../hooks/useAlertasOperativas'
import type { OperationalAlert } from '../types/alertas'
import { formatDateTime } from '../../../lib/fechaHora'

const DISMISS_KEY = 'noc.alerts.dismissed'

function loadDismissed(): Set<string> {
  try {
    const raw = sessionStorage.getItem(DISMISS_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as string[]
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

function saveDismissed(ids: Set<string>) {
  try {
    sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...ids]))
  } catch {
    /* ignore */
  }
}

/**
 * Avisos cuando un colegio en gestión se recupera y queda pendiente de cierre.
 */
export function PaginaNotificaciones() {
  const { user } = useAuth()
  const canManage = Boolean(user?.permissions?.includes('incidents.manage'))
  const alerts = useAlertasOperativas(30_000)
  const client = useQueryClient()
  const [dismissed, setDismissed] = useState<Set<string>>(() => loadDismissed())
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manageId, setManageId] = useState<number | null>(null)

  const rows = useMemo(
    () => (alerts.data?.data ?? []).filter((a) => !dismissed.has(a.id)),
    [alerts.data?.data, dismissed],
  )

  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['notifications'] }),
      client.invalidateQueries({ queryKey: ['recoveries'] }),
      client.invalidateQueries({ queryKey: ['dashboard'] }),
      client.invalidateQueries({ queryKey: ['incidents', 'queue'] }),
    ])
  }

  const confirmClose = useMutation({
    mutationFn: async (alert: OperationalAlert) => {
      await endpoints.closeIncidentTicket(alert.incident_id, 'Cierre confirmado desde notificaciones.')
      try {
        await endpoints.recoveryReview(alert.incident_id, { action: 'ACKNOWLEDGE' })
      } catch {
        /* el cierre operativo ya bastó */
      }
    },
    onSuccess: async (_data, alert) => {
      setError(null)
      dismiss(alert.id)
      await invalidate()
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar el ticket.')
    },
    onSettled: () => setBusyId(null),
  })

  const dismiss = (id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev)
      next.add(id)
      saveDismissed(next)
      return next
    })
  }

  return (
    <DisenoApp bare>
      <EncabezadoPagina
        title="Notificaciones"
        description="Pendientes de cierre y avisos de SLA del mes. Urbano avisa a las 2 h, 4 h y 6 h. Rural, cada 6 h. Cada aviso muestra lo que lleva ese ticket y el total del colegio en el mes."
        icon={<Bell className="h-5 w-5" aria-hidden />}
        actions={
          <Insignia tone={rows.length > 0 ? 'warning' : 'neutral'}>
            {rows.length} pendiente{rows.length === 1 ? '' : 's'}
          </Insignia>
        }
      />

      {error ? <p className="mb-3 text-sm text-red-600 dark:text-red-400">{error}</p> : null}

      {alerts.isLoading ? <LoadingState /> : null}
      {alerts.isError ? (
        <ErrorState message={alerts.error instanceof Error ? alerts.error.message : 'Error al cargar'} />
      ) : null}

      {!alerts.isLoading && !alerts.isError && rows.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800">
            <Bell className="h-6 w-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Sin notificaciones pendientes</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            No hay pendientes de cierre ni colegios que hayan cruzado un aviso de SLA este mes.
          </p>
        </section>
      ) : null}

      {rows.length > 0 ? (
        <ul className="grid gap-3">
          {rows.map((alert) => {
            const isSla = alert.type === 'SLA_MONTH'
            return (
            <li
              key={alert.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Insignia tone={alert.severity === 'danger' ? 'danger' : 'warning'}>
                      {isSla ? alert.title : 'Pendiente de cierre'}
                    </Insignia>
                    {isSla && alert.used_label ? (
                      <span className="text-[12px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                        Mes {alert.used_label} de {alert.cap_label}
                        {alert.over_label ? ` · pasó por ${alert.over_label}` : ` · restan ${alert.remaining_label}`}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                    {alert.local_educativo ?? alert.title}
                  </p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{alert.body}</p>
                  {isSla && alert.tickets && alert.tickets.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {alert.tickets.map((ticket) => (
                        <li key={ticket.incident_id} className="text-[12px] text-slate-600 dark:text-slate-300">
                          <span className="font-mono font-semibold">{ticket.ticket ?? `Inc #${ticket.incident_id}`}</span>
                          {' '}lleva {ticket.sla_label}
                          {ticket.active ? ' · sigue abierta' : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="mt-2 text-xs text-slate-500">
                    {alert.cid ? `CID ${alert.cid}` : 'Sin CID'}
                    {alert.codigo_local ? ` · ${alert.codigo_local}` : ''}
                    {alert.provincia ? ` · ${alert.provincia}` : ''}
                    {alert.recovered_at ? ` · Recuperado ${formatDateTime(alert.recovered_at)}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {isSla ? (
                    <Link
                      to={alert.href}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Gauge className="h-3.5 w-3.5" aria-hidden />
                      Ver historial
                    </Link>
                  ) : null}
                  {!isSla && canManage ? (
                    <Boton type="button" size="sm" variant="primary" onClick={() => setManageId(alert.incident_id)}>
                      <Wrench className="h-3.5 w-3.5" aria-hidden />
                      Seguir caso
                    </Boton>
                  ) : null}
                  {!isSla && canManage ? (
                    <Boton
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={busyId === alert.id}
                      disabled={confirmClose.isPending}
                      onClick={() => {
                        if (!window.confirm('¿Cerrar este ticket operativamente?')) return
                        setBusyId(alert.id)
                        setError(null)
                        confirmClose.mutate(alert)
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      Confirmar cierre
                    </Boton>
                  ) : null}
                  <Boton type="button" size="sm" variant="ghost" onClick={() => dismiss(alert.id)}>
                    Ocultar
                  </Boton>
                </div>
              </div>
            </li>
            )
          })}
        </ul>
      ) : null}

      <div className="mt-4">
        <Link to="/incidents/pendiente-cierre" className="text-sm font-medium text-sky-700 hover:underline dark:text-sky-300">
          Ir a pendiente de cierre
        </Link>
      </div>

      {manageId !== null ? (
        <ModalGestionIncidente
          incidentId={manageId}
          initialTab={canManage ? 'management' : 'summary'}
          readOnly={!canManage}
          onClose={() => {
            setManageId(null)
            void invalidate()
          }}
        />
      ) : null}
    </DisenoApp>
  )
}
