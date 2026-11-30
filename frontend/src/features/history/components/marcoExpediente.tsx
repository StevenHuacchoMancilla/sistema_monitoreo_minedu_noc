import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, formatTime } from '../../../lib/fechaHora'
import type { StatusTone } from '../../../lib/tokensUi'

export function PanelExpediente({
  title,
  icon,
  action,
  children,
}: {
  title: string
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {icon ? <span className="text-slate-400">{icon}</span> : null}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function CampoExpediente({
  label,
  value,
  wide = false,
  truncate = true,
}: {
  label: string
  value: ReactNode
  wide?: boolean
  truncate?: boolean
}) {
  const empty = value == null || value === '' || value === '—'
  return (
    <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <dt className="text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        {label}
      </dt>
      <dd
        className={`mt-0.5 text-[13px] text-slate-900 dark:text-slate-100 ${
          truncate ? 'truncate' : 'leading-tight tabular-nums'
        }`}
      >
        {empty ? <span className="text-slate-400">—</span> : value}
      </dd>
    </div>
  )
}

export function BaldosaResumen({
  label,
  icon,
  tone = 'neutral',
  children,
}: {
  label: string
  icon: ReactNode
  tone?: StatusTone
  children: ReactNode
}) {
  const toneClass: Record<StatusTone, string> = {
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    danger: 'text-red-600 dark:text-red-400',
    info: 'text-blue-600 dark:text-blue-400',
    cyan: 'text-cyan-600 dark:text-cyan-400',
    indigo: 'text-indigo-600 dark:text-indigo-400',
    neutral: 'text-slate-500 dark:text-slate-400',
  }
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <p className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        <span
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:!h-4 [&>svg]:!w-4 ${toneClass[tone]}`}
        >
          {icon}
        </span>
        <span className="min-w-0 truncate">{label}</span>
      </p>
      <div className="mt-1.5 min-w-0 text-[13px] text-slate-900 dark:text-slate-100">{children}</div>
    </div>
  )
}

export function ValorFechaHora({ value, hint }: { value: string | null; hint?: string }) {
  if (!value) return <span className="text-slate-400">—</span>
  return (
    <span className="flex flex-col leading-tight">
      <span className="font-semibold tabular-nums">{formatDate(value)}</span>
      <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
        {formatTime(value)}
        {hint ? ` · ${hint}` : ''}
      </span>
    </span>
  )
}

export function NotaCaso({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/40">
      <p className="text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{label}</p>
      <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-800 dark:text-slate-200">{text}</p>
    </div>
  )
}

export function EnlaceCabecera({ to, icon, children }: { to: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {icon}
      {children}
    </Link>
  )
}
