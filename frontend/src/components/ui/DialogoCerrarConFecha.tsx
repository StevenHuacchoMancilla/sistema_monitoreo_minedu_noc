import { useEffect, useState, type ReactNode } from 'react'
import { DialogoConfirmar } from './DialogoConfirmar'

/** `YYYY-MM-DDTHH:mm` en hora de Lima, para el tope del selector. */
export function limaDateTimeLocal(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`
}

type ComentarioCierre = {
  created_at?: string | null
  detail?: string | null
  observation?: string | null
}

function limaLocalToMs(value: string): number {
  const [date, time] = value.slice(0, 16).split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return Date.UTC(year, month - 1, day, hour + 5, minute)
}

function textoComentario(row: ComentarioCierre): string | null {
  const detail = (row.detail ?? '').trim()
  const source = detail || (row.observation ?? '').trim()
  if (!source || /^Actualización:\s*/iu.test(source)) return null
  const text = source.replace(/^(Caída de enlace|Queja|Requerimiento|Gestión)[^\n]*·\s*/iu, '').trim()
  return text || null
}

/** El cierre no puede quedar antes de un comentario que conserva su fecha. */
export function conflictoFechaCierre(
  managements: ComentarioCierre[],
  closedAtLocal: string,
  newComment: string,
): string | null {
  const closeMs = limaLocalToMs(closedAtLocal)
  const comments = managements
    .map((row) => ({ at: row.created_at ? Date.parse(row.created_at) : Number.NaN, text: textoComentario(row) }))
    .filter((row) => row.text && Number.isFinite(row.at))
    .sort((a, b) => a.at - b.at)
  const kept = newComment.trim() ? comments : comments.slice(0, -1)
  const blocker = kept.find((row) => row.at > closeMs)
  if (!blocker) return null
  const when = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(blocker.at))
  return `La fecha de cierre no puede ser anterior al comentario del ${when}.`
}

/** Si la casilla está apagada, no se envía fecha y el cierre usa la hora actual. */
export function cierreAnteriorLocal(enabled: boolean, value: string): string | undefined {
  if (!enabled) return undefined
  const raw = value.trim()
  if (!raw) throw new Error('Elige la fecha y hora de cierre.')
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) throw new Error('La fecha de cierre no es válida.')
  if (raw.slice(0, 16) > limaDateTimeLocal()) {
    throw new Error('La fecha de cierre no puede ser posterior a la hora actual.')
  }
  return raw.slice(0, 16)
}

export function DialogoCerrarConFecha({
  open,
  title,
  description,
  confirmLabel = 'Cerrar ticket',
  cancelLabel = 'Cancelar',
  loading = false,
  error,
  extra,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  loading?: boolean
  error?: string | null
  extra?: ReactNode
  onConfirm: (closedAt?: string) => void
  onClose: () => void
}) {
  const [enabled, setEnabled] = useState(false)
  const [value, setValue] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const max = limaDateTimeLocal()

  useEffect(() => {
    if (!open) return
    setEnabled(false)
    setValue('')
    setLocalError(null)
  }, [open])

  const shown = localError || error

  return (
    <DialogoConfirmar
      open={open}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      tone="danger"
      loading={loading}
      onClose={onClose}
      onConfirm={() => {
        try {
          setLocalError(null)
          onConfirm(cierreAnteriorLocal(enabled, value))
        } catch (err: unknown) {
          setLocalError(err instanceof Error ? err.message : 'Revisa la fecha de cierre.')
        }
      }}
    >
      <div className="space-y-2.5">
        {extra}
        <label className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug text-noc-text">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-noc-copper"
            checked={enabled}
            disabled={loading}
            onChange={(event) => {
              setEnabled(event.target.checked)
              setLocalError(null)
              if (!event.target.checked) setValue('')
            }}
          />
          <span>¿Desea cerrar con una fecha anterior?</span>
        </label>
        {enabled ? (
          <label className="block text-[12px] text-noc-muted">
            Fecha y hora de cierre
            <input
              type="datetime-local"
              className="mt-1 w-full rounded-md border border-noc-border bg-noc-raised px-2.5 py-1.5 text-[13px] text-noc-text"
              value={value}
              max={max}
              disabled={loading}
              onChange={(event) => {
                setValue(event.target.value)
                setLocalError(null)
              }}
            />
            <span className="mt-1 block">No puede ser posterior a ahora. Si no marcas la casilla, se cierra con la hora actual.</span>
          </label>
        ) : null}
        {shown ? <p className="text-[12px] text-noc-danger">{shown}</p> : null}
      </div>
    </DialogoConfirmar>
  )
}
