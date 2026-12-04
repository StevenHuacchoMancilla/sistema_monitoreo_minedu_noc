import { useQuery } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { EncabezadoPagina } from '../../../components/ui/EncabezadoPagina'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { ErrorState, LoadingState } from '../../../components/ui/Estados'
import { DataTableContainer, theadClassName, trClassName } from '../../../components/ui/MarcoTablaDatos'
import { endpoints } from '../../../api/endpoints'

const ACCENT: Record<string, string> = {
  CAIDA_ENLACE: 'border-l-noc-danger text-noc-danger',
  CAIDA_ENERGIA: 'border-l-noc-warning text-noc-warning',
  REQUERIMIENTO: 'border-l-[#A78BFA] text-[#A78BFA]',
  QUEJA: 'border-l-noc-amber text-noc-amber',
}

const PILL: Record<string, string> = {
  CAIDA_ENLACE: 'border-noc-danger/30 bg-[color-mix(in_srgb,var(--color-noc-danger)_16%,var(--color-noc-bg))] text-noc-danger',
  CAIDA_ENERGIA: 'border-noc-warning/30 bg-[color-mix(in_srgb,var(--color-noc-warning)_16%,var(--color-noc-bg))] text-noc-warning',
  REQUERIMIENTO: 'border-[#A78BFA]/30 bg-[color-mix(in_srgb,#A78BFA_16%,var(--color-noc-bg))] text-[#A78BFA]',
  QUEJA: 'border-noc-amber/30 bg-[color-mix(in_srgb,var(--color-noc-amber)_16%,var(--color-noc-bg))] text-noc-amber',
}

const LONG_COLUMNS = new Set(['detalle', 'actividades'])
const TIME_COLUMNS = new Set(['reportado_at', 'ticket_at', 'solucion_at', 'horas_totales', 'horas_efectivas'])

const COLUMNS: Array<{ key: string; label: string }> = [
  { key: 'codigo_local', label: 'Código local' },
  { key: 'local_educativo', label: 'Institución educativa' },
  { key: 'departamento', label: 'Departamento' },
  { key: 'provincia', label: 'Provincia' },
  { key: 'distrito', label: 'Distrito' },
  { key: 'contacto', label: 'Contacto' },
  { key: 'minedu_label', label: 'Tipo' },
  { key: 'reportado_at', label: 'Reporte' },
  { key: 'ticket_at', label: 'Ticket' },
  { key: 'solucion_at', label: 'Solución' },
  { key: 'horas_totales', label: 'Total 24 h' },
  { key: 'horas_efectivas', label: 'Efectiva 8–16' },
  { key: 'detalle', label: 'Solución aplicada' },
  { key: 'actividades', label: 'Actividades' },
]

export function PaginaReporteMinedu() {
  const report = useQuery({
    queryKey: ['reports', 'minedu'],
    queryFn: endpoints.mineduReport,
  })

  return (
    <DisenoApp bare>
      <EncabezadoPagina
        title="Anexo 30 · atención de incidentes"
        description="Total es el reloj de 24 horas. Efectiva solo cuenta de 8:00 a 16:00 y resta la parada de reloj que cae en ese horario."
        icon={<FileSpreadsheet className="h-5 w-5" aria-hidden />}
        actions={
          <a
            href={endpoints.mineduXlsxUrl()}
            className="inline-flex h-9 items-center gap-2 rounded-[6px] border border-noc-copper-2/40 bg-noc-copper px-3.5 text-[13px] font-medium text-white transition duration-100 ease-out hover:bg-noc-copper-deep"
          >
            <Download className="h-4 w-4" aria-hidden />
            Descargar XLSX
          </a>
        }
      />

      {report.isLoading ? <LoadingState /> : null}
      {report.isError ? <ErrorState message="No se pudo cargar el Anexo 30" /> : null}

      {report.data ? (
        <>
          <div className="mb-4 grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
            {report.data.groups.map((group) => (
              <div
                key={group.key}
                className={`min-w-0 rounded-[8px] border border-noc-border border-l-2 bg-noc-surface px-4 py-3 ${ACCENT[group.key] ?? 'border-l-noc-border text-noc-text'}`}
              >
                <p className="truncate text-[11px] font-semibold tracking-[0.06em] text-noc-muted uppercase">{group.label}</p>
                <p className="mt-1 font-display text-[28px] leading-none font-semibold tabular-nums">{group.total}</p>
              </div>
            ))}
          </div>
          {report.data.rows.length === 0 ? (
            <p className="mb-3 text-[13px] text-noc-muted">
              Todavía no hay caídas con razón MINEDU este mes. La vista previa ya tiene las columnas del Excel.
            </p>
          ) : null}
          <DataTableContainer>
            <table className="w-full min-w-[1400px] border-collapse text-left text-[13px] text-noc-text">
              <thead className={theadClassName}>
                <tr>
                  <th className="px-3 py-2 text-left font-semibold whitespace-nowrap text-noc-faint">N°</th>
                  {COLUMNS.map((column) => (
                    <th key={column.key} className="px-3 py-2 text-left font-semibold whitespace-nowrap text-noc-faint">{column.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.data.rows.length === 0 ? (
                  <tr>
                    <td className="px-3 py-8 text-center text-noc-muted" colSpan={COLUMNS.length + 1}>
                      Sin registros. Asigna Caída de enlace, Requerimiento o Queja en la gestión.
                    </td>
                  </tr>
                ) : report.data.rows.map((row, index) => (
                  <tr key={String(row.incident_id)} className={trClassName}>
                    <td className="px-3 py-2 align-top font-mono text-[12px] text-noc-muted tabular-nums">{index + 1}</td>
                    {COLUMNS.map((column) => (
                      <td key={column.key} className={cellClassName(column.key)}>
                        <CellValue column={column.key} value={row[column.key]} reason={String(row.minedu_reason ?? '')} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableContainer>
          <p className="mt-3">
            <Insignia tone="neutral">{report.data.total} registro(s) del mes</Insignia>
          </p>
        </>
      ) : null}
    </DisenoApp>
  )
}

function cellClassName(key: string) {
  if (LONG_COLUMNS.has(key)) return 'max-w-[18rem] px-3 py-2 align-top text-[13px] leading-relaxed text-noc-text'
  if (TIME_COLUMNS.has(key)) return 'whitespace-nowrap px-3 py-2 align-top font-mono text-[12px] text-noc-muted tabular-nums'
  if (key === 'codigo_local') return 'whitespace-nowrap px-3 py-2 align-top font-mono text-[13px] text-noc-copper-2 tabular-nums'
  return 'whitespace-nowrap px-3 py-2 align-top text-[13px] text-noc-text'
}

function CellValue({ column, value, reason }: { column: string; value: unknown; reason: string }) {
  const text = value == null || value === '' ? '—' : String(value)
  if (column === 'minedu_label') {
    return (
      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${PILL[reason] ?? 'border-noc-border bg-noc-surface-2 text-noc-muted'}`}>
        {text}
      </span>
    )
  }
  if (LONG_COLUMNS.has(column)) {
    return <div className="max-h-28 overflow-y-auto whitespace-pre-wrap">{text}</div>
  }
  return <>{text}</>
}
