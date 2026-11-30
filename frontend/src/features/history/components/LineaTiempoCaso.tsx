import { useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  CircleCheck,
  History,
  Lock,
  MessageSquare,
  Phone,
  PhoneOff,
  Ticket,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import { EmptyState } from '../../../components/ui/Estados'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { FOLLOWUP_LABELS } from '../../../components/ui/Insignia'
import { formatDate, formatTime } from '../../../lib/fechaHora'
import type { StatusTone } from '../../../lib/tokensUi'
import type { CaseTimelineEvent, CaseTimelineGroup } from '../types/historial'
import { PanelExpediente } from './marcoExpediente'
import { VistaDetalleEvento } from './VistaDetalleEvento'

const GROUPS: Array<{ value: CaseTimelineGroup | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Todo' },
  { value: 'GESTION', label: 'Comentarios' },
  { value: 'SISTEMA', label: 'Hitos' },
]

const GROUP_TONE: Record<CaseTimelineGroup, StatusTone> = {
  GESTION: 'info',
  TRACKING: 'indigo',
  CAMPO: 'cyan',
  REVISION: 'warning',
  SISTEMA: 'neutral',
}

const GROUP_DOT: Record<CaseTimelineGroup, string> = {
  GESTION: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300',
  TRACKING:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
  CAMPO: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950 dark:text-cyan-300',
  REVISION:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300',
  SISTEMA:
    'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
}

const ICONS: Record<string, LucideIcon> = {
  phone: Phone,
  phone_missed: PhoneOff,
  message: MessageSquare,
  wrench: Wrench,
  check: CircleCheck,
  activity: Activity,
  alert: TriangleAlert,
  truck: Wrench,
  ticket: Ticket,
  lock: Lock,
}

const chipIdle =
  'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
const chipOn = 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'

export function LineaTiempoCaso({ events, incidentId }: { events: CaseTimelineEvent[]; incidentId: number }) {
  const [group, setGroup] = useState<CaseTimelineGroup | 'ALL' | 'EVENTO'>('ALL')

  const counts = useMemo(() => {
    const out: Record<string, number> = { ALL: events.length }
    for (const e of events) out[e.group] = (out[e.group] ?? 0) + 1
    return out
  }, [events])

  const days = useMemo(() => {
    const filtered = group === 'ALL' || group === 'EVENTO' ? events : events.filter((e) => e.group === group)
    const source = group === 'EVENTO' ? [] : filtered
    const byDay = new Map<string, CaseTimelineEvent[]>()
    for (const e of source) {
      const key = formatDate(e.at)
      const list = byDay.get(key)
      if (list) list.push(e)
      else byDay.set(key, [e])
    }
    return [...byDay.entries()]
  }, [events, group])

  return (
    <PanelExpediente
      title="Historial completo del caso"
      icon={<History className="h-4 w-4" />}
      action={
        <div className="flex flex-wrap gap-1">
          {GROUPS.filter((g) => g.value === 'ALL' || counts[g.value]).map((g) => (
            <button
              key={g.value}
              type="button"
              onClick={() => setGroup(g.value)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                group === g.value ? chipOn : chipIdle
              }`}
            >
              {g.label} <span className="tabular-nums opacity-70">{counts[g.value] ?? 0}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setGroup('EVENTO')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              group === 'EVENTO' ? chipOn : chipIdle
            }`}
          >
            Detalle de evento
          </button>
        </div>
      }
    >
      {group === 'EVENTO' ? (
        <VistaDetalleEvento incidentId={incidentId} />
      ) : days.length === 0 ? (
        <EmptyState title="Sin eventos" description="No hay eventos registrados para este filtro." />
      ) : (
        <div className="space-y-5">
          {days.map(([day, dayEvents]) => (
            <section key={day}>
              <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                {day}
              </p>
              <ol className="relative ml-2.5 border-l border-slate-200 dark:border-slate-800">
                {dayEvents.map((event) => (
                  <EventoLinea key={event.id} event={event} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </PanelExpediente>
  )
}

function EventoLinea({ event }: { event: CaseTimelineEvent }) {
  const Icon = ICONS[event.icon] ?? Activity
  const before = event.status_before ? FOLLOWUP_LABELS[event.status_before] ?? event.status_before : null
  const after = event.status_after ? FOLLOWUP_LABELS[event.status_after] ?? event.status_after : null

  return (
    <li className="relative pb-4 pl-6 last:pb-0">
      <span
        className={`absolute top-0 -left-[11px] inline-flex h-[22px] w-[22px] items-center justify-center rounded-full border ${GROUP_DOT[event.group]}`}
      >
        <Icon className="h-3 w-3" aria-hidden />
      </span>
      <div className="min-w-0 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <time className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
            {formatTime(event.at)}
          </time>
          <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{event.title}</p>
          <Insignia tone={GROUP_TONE[event.group]}>{event.role}</Insignia>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Por <span className="font-medium text-slate-700 dark:text-slate-300">{event.actor ?? 'Sistema'}</span>
        </p>
        {event.detail ? (
          <p className="mt-1 text-[13px] whitespace-pre-line text-slate-700 dark:text-slate-300">{event.detail}</p>
        ) : null}
        {before || after ? (
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Estado: {before ?? '—'} → <span className="font-semibold">{after ?? '—'}</span>
          </p>
        ) : null}
        {event.contact ? (
          <p className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-md bg-white px-2 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
            <Phone className="h-3 w-3" aria-hidden />
            {[event.contact.name, event.contact.role].filter(Boolean).join(' · ') || 'Contacto sin nombre'}
            {event.contact.phone ? <span className="tabular-nums">· {event.contact.phone}</span> : null}
          </p>
        ) : null}
      </div>
    </li>
  )
}
