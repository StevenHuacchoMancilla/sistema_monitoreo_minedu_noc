const pill = {
  success:
    'rounded-full border border-noc-success/30 bg-[color-mix(in_srgb,var(--color-noc-success)_16%,var(--color-noc-bg))] text-noc-success',
  warning:
    'rounded-full border border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] text-noc-warning',
  danger:
    'rounded-full border border-noc-danger/30 bg-[color-mix(in_srgb,var(--color-noc-danger)_16%,var(--color-noc-bg))] text-noc-danger',
  info:
    'rounded-full border border-noc-info/30 bg-[color-mix(in_srgb,var(--color-noc-info)_16%,var(--color-noc-bg))] text-noc-info',
  neutral: 'rounded-full border border-noc-border bg-noc-surface-2 text-noc-muted',
} as const

const tones: Record<string, string> = {
  OPERATIVO: pill.success,
  CAIDO: pill.danger,
  PARCIAL: pill.warning,
  PAUSADO: pill.neutral,
  SIN_DATOS: pill.neutral,
  DESCONOCIDO: pill.neutral,
  VINCULADO: pill.info,
  OFFLINE: pill.danger,
  UNKNOWN: pill.neutral,
  MATCHED: pill.success,
  PENDIENTE_CONTACTO: pill.warning,
  EN_GESTION: pill.info,
  EN_DESCARTE: pill.warning,
  EN_ESPERA: pill.info,
  ESCALADO: pill.warning,
  TECNICO_EN_CAMPO: pill.info,
  PENDIENTE_CIERRE: pill.warning,
  RECUPERADO: pill.success,
  RECUPERADA: pill.success,
  CERRADO: pill.neutral,
  ACTIVA: pill.danger,
  REINCIDENTE: pill.warning,
  EN_INCIDENCIA: pill.danger,
}

export const FOLLOWUP_LABELS: Record<string, string> = {
  PENDIENTE_CONTACTO: 'Pendiente de gestión',
  EN_GESTION: 'En gestión',
  EN_DESCARTE: 'En descarte',
  EN_ESPERA: 'En espera',
  ESCALADO: 'Escalado',
  TECNICO_EN_CAMPO: 'Técnico en campo',
  PENDIENTE_CIERRE: 'Pendiente de cierre',
  RECUPERADO: 'Recuperado',
  CERRADO: 'Cerrado',
}

export const PRTG_STATUS_LABELS: Record<string, string> = {
  OPERATIVO: 'Operativo',
  CAIDO: 'Caído',
  PARCIAL: 'Parcial caído',
  PAUSADO: 'Pausado',
  SIN_DATOS: 'Sin datos',
  DESCONOCIDO: 'Desconocido',
}

export function Insignia({ value, label }: { value?: string | null; label?: string }) {
  const key = (value ?? 'UNKNOWN').toUpperCase()
  const cls = tones[key] ?? 'text-noc-muted'
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 truncate px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${cls}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />
      {label ?? FOLLOWUP_LABELS[key] ?? PRTG_STATUS_LABELS[key] ?? value ?? '—'}
    </span>
  )
}
