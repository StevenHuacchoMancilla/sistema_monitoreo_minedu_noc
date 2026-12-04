import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  AlertOctagon,
  Bell,
  ChevronDown,
  CircleCheck,
  FileSpreadsheet,
  Sheet,
  Radio,
  ClipboardList,
  Files,
  GraduationCap,
  ListChecks,
  History,
  Layers,
  LayoutDashboard,
  Map,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Settings,
  ShieldAlert,
  Ticket,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import { useDashboardSummary } from '../features/dashboard/hooks/useDashboard'
import { useAlertasOperativas } from '../features/notifications/hooks/useAlertasOperativas'
import { useCaidasRecientes } from '../features/outages-feed/hooks/useCaidasRecientes'
import { useRestauracionesRecientes } from '../features/restorations/hooks/useRestauracionesRecientes'
import { usePermisos } from '../features/auth/hooks/usePermisos'
import { P, type Permission } from '../features/auth/permisos'
import { useSidebar } from './DisenoApp'

type NavSection = 'operacion' | 'reportes' | 'consulta'

type NavItem = {
  to: string
  label: string
  end?: boolean
  section: NavSection
  badgeKey?:
    | 'caidas_totales'
    | 'pendientes_contacto'
    | 'en_gestion'
    | 'pendiente_cierre'
    | 'incidencias_graves'
    | 'enlace_parcial'
    | 'requerimientos'
    | 'caidas_masivas'
    | 'concentraciones'
    | 'recuperados'
    | 'tracking_abiertos'
    | 'notificaciones'
    | 'caidas_recientes'
    | 'restablecimientos'
    | 'mantenimientos'
  tone?: 'danger' | 'warn' | 'info' | 'muted' | 'success'
  icon: LucideIcon
  accent?: 'prtg'
  permission: Permission
}

const SECTION_LABEL: Record<NavSection, string> = {
  operacion: 'Operación',
  reportes: 'Reportes',
  consulta: 'Consulta',
}

const NAV: NavItem[] = [
  { section: 'operacion', to: '/dashboard/prtg', label: 'Resumen PRTG', end: true, icon: LayoutDashboard, accent: 'prtg', permission: P.dashboardPrtg },
  { section: 'operacion', to: '/incidents/total', label: 'Caídas totales', badgeKey: 'caidas_totales', tone: 'danger', icon: Layers, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/pendiente-gestion', label: 'Pendientes de gestión', badgeKey: 'pendientes_contacto', tone: 'warn', icon: Phone, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/managing', label: 'En gestión', badgeKey: 'en_gestion', tone: 'info', icon: Activity, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/pendiente-cierre', label: 'Pendiente de cierre', badgeKey: 'pendiente_cierre', tone: 'warn', icon: ShieldAlert, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/graves', label: 'Incidencias', badgeKey: 'incidencias_graves', tone: 'danger', icon: AlertOctagon, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/requerimientos', label: 'Requerimientos', badgeKey: 'requerimientos', tone: 'info', icon: ClipboardList, permission: P.incidentsView },
  { section: 'operacion', to: '/incidents/enlace-parcial', label: 'Enlace parcial', badgeKey: 'enlace_parcial', tone: 'warn', icon: Network, permission: P.incidentsView },
  { section: 'operacion', to: '/maintenance', label: 'Mantenimientos', badgeKey: 'mantenimientos', tone: 'info', icon: Wrench, permission: P.incidentsView },
  { section: 'operacion', to: '/recoveries', label: 'Recuperados', badgeKey: 'recuperados', tone: 'success', icon: CircleCheck, permission: P.recoveriesView },
  { section: 'operacion', to: '/mass-outages', label: 'Caídas masivas', badgeKey: 'caidas_masivas', tone: 'danger', icon: Network, permission: P.adminView },
  { section: 'operacion', to: '/concentrations', label: 'Concentraciones', badgeKey: 'concentraciones', tone: 'muted', icon: Map, permission: P.adminView },
  { section: 'reportes', to: '/reports/operational', label: 'Lista para reporte', icon: FileSpreadsheet, permission: P.reportsView },
  { section: 'reportes', to: '/reports/general', label: 'Seguimiento de caídas', icon: Files, permission: P.reportsView },
  { section: 'reportes', to: '/reports/ticketera', label: 'Histórico de tickets', icon: Ticket, permission: P.reportsView },
  { section: 'reportes', to: '/reports/excel-google', label: 'Excel de Google', icon: Sheet, permission: P.incidentsView },
  { section: 'reportes', to: '/reports/minedu', label: 'Anexo 30 MINEDU', icon: Files, permission: P.reportsView },
  { section: 'reportes', to: '/reports/solicitudes', label: 'Solicitudes', icon: ListChecks, permission: P.reportsView },
  { section: 'consulta', to: '/history/schools', label: 'Historial por colegio', icon: History, permission: P.historyView },
  { section: 'consulta', to: '/schools', label: 'Locales educativos', icon: GraduationCap, permission: P.schoolsView },
  { section: 'consulta', to: '/notifications', label: 'Notificaciones', badgeKey: 'notificaciones', tone: 'warn', icon: Bell, permission: P.incidentsView },
  { section: 'consulta', to: '/outages', label: 'Caídas', badgeKey: 'caidas_recientes', tone: 'danger', icon: TriangleAlert, permission: P.incidentsView },
  { section: 'consulta', to: '/restorations', label: 'Restablecimientos', badgeKey: 'restablecimientos', tone: 'success', icon: Radio, permission: P.recoveriesView },
  { section: 'consulta', to: '/admin', label: 'Administración', icon: Settings, permission: P.adminView },
]

const toneClass: Record<NonNullable<NavItem['tone']>, string> = {
  danger:
    'rounded-full bg-[color-mix(in_srgb,var(--color-noc-danger)_18%,var(--color-noc-bg))] px-1.5 py-0.5 font-mono text-[11px] text-noc-danger',
  warn:
    'rounded-full bg-[color-mix(in_srgb,var(--color-noc-warning)_18%,var(--color-noc-bg))] px-1.5 py-0.5 font-mono text-[11px] text-noc-warning',
  info:
    'rounded-full bg-[color-mix(in_srgb,var(--color-noc-info)_18%,var(--color-noc-bg))] px-1.5 py-0.5 font-mono text-[11px] text-noc-info',
  muted: 'rounded-full bg-noc-interactive px-1.5 py-0.5 font-mono text-[11px] text-noc-muted',
  success:
    'rounded-full bg-[color-mix(in_srgb,var(--color-noc-success)_18%,var(--color-noc-bg))] px-1.5 py-0.5 font-mono text-[11px] text-noc-success',
}

function MarcaNoc() {
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-noc-copper text-white">
      <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden>
        <rect x="1" y="1" width="8" height="8" rx="1.2" fill="currentColor" />
        <rect x="11" y="1" width="8" height="8" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.15" />
        <rect x="1" y="11" width="8" height="8" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.15" />
        <rect x="11" y="11" width="8" height="8" rx="1.2" fill="currentColor" opacity="0.55" />
      </svg>
    </span>
  )
}

export function BarraLateral({
  onNavigate,
  forceExpanded = false,
}: {
  onNavigate?: () => void
  forceExpanded?: boolean
}) {
  const summary = useDashboardSummary(120_000)
  const { can } = usePermisos()
  const alerts = useAlertasOperativas(120_000, can(P.incidentsView))
  const outages = useCaidasRecientes(60, 60_000, can(P.incidentsView))
  const restorations = useRestauracionesRecientes(60, 60_000, can(P.recoveriesView))
  const nav = summary.data?.nav as Record<string, number> | undefined
  const notifCount = alerts.data?.meta.total ?? alerts.data?.data?.length ?? 0
  const outageCount = outages.data?.meta.recent ?? 0
  const restorationCount = restorations.data?.meta.recent ?? 0
  const { collapsed, toggle } = useSidebar()
  const isCollapsed = forceExpanded ? false : collapsed
  const [sectionsOpen, setSectionsOpen] = useState<Record<NavSection, boolean>>(() => {
    try {
      const raw = localStorage.getItem('noc.nav.sections')
      const parsed = raw ? (JSON.parse(raw) as Partial<Record<NavSection, boolean>>) : {}
      return { operacion: true, reportes: true, consulta: true, ...parsed }
    } catch {
      return { operacion: true, reportes: true, consulta: true }
    }
  })
  const items = NAV.filter((item) => can(item.permission))
  const sections = (['operacion', 'reportes', 'consulta'] as const).filter((section) =>
    items.some((item) => item.section === section),
  )

  const toggleSection = (section: NavSection) => {
    setSectionsOpen((prev) => {
      const next = { ...prev, [section]: !prev[section] }
      localStorage.setItem('noc.nav.sections', JSON.stringify(next))
      return next
    })
  }

  return (
    <aside className="flex h-full flex-col border-r border-noc-border-2 bg-noc-nav text-noc-muted">
      <div className={`flex h-[52px] items-center gap-3 border-b border-noc-border ${isCollapsed ? 'justify-center px-2' : 'px-4'}`}>
        <MarcaNoc />
        {!isCollapsed ? (
          <div className="min-w-0">
            <p className="truncate font-display text-[14px] font-semibold tracking-tight text-noc-text">NOC LORETO</p>
            <p className="truncate font-mono text-[10px] tracking-wide text-noc-copper-2 uppercase">v2 · Monitoreo</p>
          </div>
        ) : null}
      </div>

      <div className={`flex-1 overflow-y-auto py-4 ${isCollapsed ? 'px-2' : 'px-3'}`}>
        <nav className="space-y-4">
          {sections.map((section) => {
            const sectionItems = items.filter((item) => item.section === section)
            const open = isCollapsed || sectionsOpen[section]
            return (
              <div key={section}>
                {!isCollapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(section)}
                    className="mb-1 flex w-full items-center justify-between rounded-md px-2 py-1 text-[10px] font-medium tracking-[0.16em] text-noc-faint uppercase transition hover:text-noc-muted"
                    aria-expanded={open}
                  >
                    {SECTION_LABEL[section]}
                    <ChevronDown className={`h-3.5 w-3.5 transition ${open ? '' : '-rotate-90'}`} aria-hidden />
                  </button>
                ) : section !== 'operacion' ? (
                  <div className="my-2 border-t border-noc-border-2" />
                ) : null}
                {open ? (
                <ul className="space-y-1">
                  {sectionItems.map((item) => {
                    const badge =
                      item.badgeKey === 'notificaciones'
                        ? notifCount
                        : item.badgeKey === 'caidas_recientes'
                          ? outageCount
                          : item.badgeKey === 'restablecimientos'
                            ? restorationCount
                            : item.badgeKey
                              ? (nav?.[item.badgeKey] ?? 0)
                              : null
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          onClick={onNavigate}
                          title={item.label}
                          className={({ isActive }) =>
                            [
                              'group relative flex items-center gap-2 rounded-[6px] text-[13px] transition duration-100',
                              isCollapsed ? 'justify-center px-2 py-2' : 'px-2.5 py-1.5',
                              isActive
                                ? 'border border-noc-copper-2/25 bg-noc-copper/15 font-medium text-noc-copper-2'
                                : 'text-noc-muted hover:bg-noc-surface hover:text-noc-text',
                            ].join(' ')
                          }
                        >
                          {({ isActive }) => (
                            <>
                          {isActive && !isCollapsed ? (
                            <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-noc-copper-2" aria-hidden />
                          ) : null}
                          <item.icon className="h-4 w-4 shrink-0" aria-hidden />
                          {!isCollapsed ? (
                            <>
                              <span className="min-w-0 flex-1 truncate">{item.label}</span>
                              {badge !== null && badge > 0 ? (
                                <span
                                  className={`min-w-[1.25rem] text-center tabular-nums ${
                                    item.tone ? toneClass[item.tone] : toneClass.muted
                                  }`}
                                >
                                  {badge > 99 ? '99+' : badge}
                                </span>
                              ) : null}
                            </>
                          ) : null}
                            </>
                          )}
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
                ) : null}
              </div>
            )
          })}
        </nav>
      </div>

      {!forceExpanded ? (
        <div className="border-t border-noc-border-2 p-2">
          <button
            type="button"
            onClick={toggle}
            className="flex w-full items-center justify-center gap-2 rounded-md px-2 py-2 text-xs text-noc-faint transition hover:bg-noc-surface hover:text-noc-text"
          >
            {isCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!isCollapsed ? <span>Colapsar</span> : null}
          </button>
        </div>
      ) : null}
    </aside>
  )
}
