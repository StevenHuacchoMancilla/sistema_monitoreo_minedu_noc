/** Copper Operations — estados discretos, sin pastillas saturadas. */

const surface = (token: string) =>
  `rounded-full border border-noc-${token}/30 bg-[color-mix(in_srgb,var(--color-noc-${token})_16%,var(--color-noc-bg))] px-2.5 py-0.5`

const quiet = {
  success: `${surface('success')} text-noc-success`,
  warning: `${surface('warning')} text-noc-warning`,
  danger: `${surface('danger')} text-noc-danger`,
  info: `${surface('info')} text-noc-info`,
  neutral: 'rounded-full border border-noc-border bg-noc-surface-2 px-2.5 py-0.5 text-noc-muted',
} as const

export const statusTone = {
  success: { badge: quiet.success, iconBg: 'bg-noc-raised text-noc-success', soft: 'bg-noc-raised' },
  warning: { badge: quiet.warning, iconBg: 'bg-noc-raised text-noc-warning', soft: 'bg-noc-raised' },
  danger: { badge: quiet.danger, iconBg: 'bg-noc-raised text-noc-danger', soft: 'bg-noc-raised' },
  info: { badge: quiet.info, iconBg: 'bg-noc-raised text-noc-info', soft: 'bg-noc-raised' },
  cyan: { badge: quiet.info, iconBg: 'bg-noc-raised text-noc-info', soft: 'bg-noc-raised' },
  indigo: { badge: quiet.neutral, iconBg: 'bg-noc-raised text-noc-faint', soft: 'bg-noc-raised' },
  neutral: { badge: quiet.neutral, iconBg: 'bg-noc-raised text-noc-faint', soft: 'bg-noc-surface-2' },
} as const

export type StatusTone = keyof typeof statusTone

export const techBadgeClass = (tech?: string | null): string => {
  const t = (tech ?? '').toUpperCase()
  if (t.includes('GPON')) return quiet.info
  if (t.includes('P2P') || t.includes('PTP')) return 'bg-transparent text-noc-copper-2'
  return quiet.neutral
}

export const inputClassName =
  'h-9 w-full min-w-0 rounded-[6px] border border-noc-border bg-noc-bg px-3 text-[13px] text-noc-text outline-none transition duration-100 placeholder:text-noc-disabled focus:border-noc-copper-2 focus:ring-2 focus:ring-noc-copper/25 disabled:cursor-not-allowed disabled:text-noc-disabled'

export const labelClassName =
  'mb-1.5 block text-[11px] font-medium tracking-[0.08em] text-noc-faint uppercase'
