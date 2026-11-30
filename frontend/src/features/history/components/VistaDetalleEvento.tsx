import { useQuery } from '@tanstack/react-query'
import { endpoints } from '../../../api/endpoints'
import type { IncidentDetail } from '../../../types/api'

type Ticket = NonNullable<IncidentDetail['ticket']>

function horaLima(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function lineas(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function Fila({ label, children }: { label: string; children: string }) {
  return (
    <div className="grid gap-1 border-b border-slate-100 py-2 last:border-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3 dark:border-slate-800">
      <dt className="text-[12px] font-semibold text-slate-500">{label}</dt>
      <dd className="text-[13px] whitespace-pre-line text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  )
}

function Lista({ label, value }: { label: string; value: string | null | undefined }) {
  const items = lineas(value)
  return (
    <div className="grid gap-1 border-b border-slate-100 py-2 last:border-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3 dark:border-slate-800">
      <dt className="text-[12px] font-semibold text-slate-500">{label}</dt>
      <dd className="text-[13px] text-slate-800 dark:text-slate-100">
        {items.length === 0 ? (
          '—'
        ) : (
          <ul className="space-y-0.5">
            {items.map((item) => (
              <li key={item}>• {item.replace(/^[-•*]\s*/, '')}</li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  )
}

function Cuerpo({ ticket }: { ticket: Ticket | null | undefined }) {
  const texto = ticket?.event_detail?.trim() ?? ''
  const inicio = ticket?.arrived_at ?? ticket?.opened_at ?? null
  const hayDatos =
    texto !== '' ||
    Boolean(ticket?.technician_name || ticket?.technician_phone || ticket?.activities || ticket?.materials || ticket?.polygon || ticket?.visit_reason)

  if (!ticket || !hayDatos) {
    return (
      <p className="text-[13px] text-slate-500">
        Este ticket no tiene detalle de evento. La imagen del ticket igual se puede descargar desde el historial del colegio.
      </p>
    )
  }

  return (
    <dl>
      <Fila label="Hora de inicio">{horaLima(inicio)}</Fila>
      <Fila label="Datos del técnico">{ticket.technician_name?.trim() || '—'}</Fila>
      <Fila label="Celular">{ticket.technician_phone?.trim() || '—'}</Fila>
      {ticket.polygon?.trim() ? <Fila label="Polígono">{ticket.polygon.trim()}</Fila> : null}
      {ticket.visit_reason?.trim() ? <Fila label="Motivo de visita">{ticket.visit_reason.trim()}</Fila> : null}
      <Lista label="Actividades ejecutadas" value={ticket.activities} />
      <Lista label="Materiales utilizados" value={ticket.materials} />
      {ticket.kind !== 'PREVENTIVO' ? (
        <Fila label="Hora de restablecimiento">{horaLima(ticket.restored_at)}</Fila>
      ) : null}
      <Fila label="Hora de salida">{horaLima(ticket.departed_at)}</Fila>
    </dl>
  )
}

/** Solo lectura. El texto sale del ticket ya guardado; no edita nada. */
export function VistaDetalleEvento({ incidentId }: { incidentId: number }) {
  const detail = useQuery({
    queryKey: ['incidents', incidentId],
    queryFn: () => endpoints.incidentDetail(incidentId),
  })

  if (detail.isLoading) {
    return <p className="text-[13px] text-slate-500">Cargando detalle de evento…</p>
  }
  if (detail.isError) {
    return <p className="text-[13px] text-red-600">No se pudo cargar el detalle de evento.</p>
  }

  return <Cuerpo ticket={detail.data?.ticket} />
}
