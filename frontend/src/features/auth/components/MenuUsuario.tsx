import { useEffect, useRef, useState } from 'react'
import { ChevronDown, KeyRound, LogOut, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/ContextoAuth'
import { SelectorTemas } from '../../theme/SelectorTemas'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function MenuUsuario() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  if (!user) return null

  const onLogout = async () => {
    setOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  const go = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-[6px] border border-noc-border bg-noc-surface-2 py-1 pr-2.5 pl-1.5 text-left transition duration-100 hover:border-noc-disabled"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-noc-copper text-[11px] font-semibold text-white">
          {initials(user.name)}
        </span>
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-[9rem] truncate text-[12px] font-medium text-noc-text">
            {user.name}
          </span>
          <span className="block truncate text-[11px] text-noc-muted">{user.role_label}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-noc-muted" aria-hidden />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1.5 w-64 overflow-hidden rounded-[12px] border border-noc-border bg-noc-surface py-1"
        >
          <div className="border-b border-noc-border px-3 py-2">
            <p className="truncate text-sm font-semibold text-noc-text">{user.name}</p>
            <p className="truncate text-xs text-noc-muted">{user.role_label}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-noc-text hover:bg-noc-interactive"
            onClick={() => go('/profile')}
          >
            <UserRound className="h-4 w-4 text-slate-400" aria-hidden />
            Mi perfil
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-noc-text hover:bg-noc-interactive"
            onClick={() => go('/profile#password')}
          >
            <KeyRound className="h-4 w-4 text-slate-400" aria-hidden />
            Cambiar contraseña
          </button>
          <div className="my-1 border-t border-noc-line" />
          <SelectorTemas />
          <div className="my-1 border-t border-noc-line" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
            onClick={() => void onLogout()}
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Cerrar sesión
          </button>
        </div>
      ) : null}
    </div>
  )
}
