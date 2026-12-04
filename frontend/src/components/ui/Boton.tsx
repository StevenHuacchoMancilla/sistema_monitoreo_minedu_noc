import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Loader2 } from 'lucide-react'

const variants = {
  primary:
    'border border-noc-copper-2/40 bg-noc-copper text-white hover:bg-noc-copper-deep',
  secondary:
    'border border-noc-border bg-noc-surface-2 text-noc-text hover:border-noc-disabled hover:bg-noc-interactive',
  ghost:
    'text-noc-copper-2 hover:bg-noc-copper/15',
  danger:
    'border border-noc-danger/30 bg-[color-mix(in_srgb,var(--color-noc-danger)_16%,var(--color-noc-bg))] text-noc-danger hover:bg-noc-danger hover:text-white',
} as const

const sizes = {
  sm: 'h-8 gap-1.5 rounded-[6px] px-2.5 text-xs',
  md: 'h-9 gap-2 rounded-[6px] px-3.5 text-[13px]',
  lg: 'h-10 gap-2 rounded-[6px] px-4 text-sm',
} as const

export function Boton({
  children,
  variant = 'secondary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center font-medium transition duration-100 ease-out disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  )
}
