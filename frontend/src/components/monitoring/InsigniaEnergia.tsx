/** Insignia de fuente de energía del colegio (red pública / panel solar). */
export function InsigniaEnergia({
  energy,
  size = 'md',
}: {
  energy?: string | null
  size?: 'sm' | 'md'
}) {
  const value = (energy ?? '').trim().toUpperCase()
  const pad = size === 'sm' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[12px]'

  if (value.includes('PANEL') || value.includes('SOLAR')) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] font-medium text-noc-warning ${pad}`}
        title={energy ?? 'Panel solar'}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-noc-warning" aria-hidden />
        Panel solar
      </span>
    )
  }

  if (value.includes('RED')) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border border-noc-success/30 bg-[color-mix(in_srgb,var(--color-noc-success)_16%,var(--color-noc-bg))] font-medium text-noc-success ${pad}`}
        title={energy ?? 'Red pública'}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-noc-success" aria-hidden />
        Red pública
      </span>
    )
  }

  if (value !== '') {
    return (
      <span
        className={`inline-flex rounded-[6px] border border-noc-border bg-noc-surface-2 font-medium text-noc-text ${pad}`}
        title={energy ?? undefined}
      >
        {energy}
      </span>
    )
  }

  return (
    <span className={`inline-flex rounded-[6px] border border-noc-border bg-noc-surface font-medium text-noc-faint ${pad}`}>
      Sin energía
    </span>
  )
}
