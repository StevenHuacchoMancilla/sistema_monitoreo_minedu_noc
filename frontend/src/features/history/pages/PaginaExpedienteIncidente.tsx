import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import {
  ChevronRight,
  CircleCheck,
  Clock3,
  FileText,
  History,
  Lock,
  Phone,
  Printer,
  School,
  TriangleAlert,
} from 'lucide-react'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { EncabezadoPagina } from '../../../components/ui/EncabezadoPagina'
import { Boton } from '../../../components/ui/Boton'
import { Insignia } from '../../../components/ui/InsigniaSuave'
import { ErrorState, LoadingState } from '../../../components/ui/Estados'
import { CaseStatusBadge, ContactOutcomeBadge } from '../../../components/monitoring/InsigniasEstado'
import { formatDateTime } from '../../../lib/fechaHora'
import { fetchIncidentCaseFile } from '../api/apiHistorial'
import { EvidenciasCaso } from '../components/EvidenciasCaso'
import { LateralExpediente } from '../components/LateralExpediente'
import { LineaTiempoCaso } from '../components/LineaTiempoCaso'
import { BaldosaResumen, EnlaceCabecera, ValorFechaHora } from '../components/marcoExpediente'
import { ResumenCasoExpediente } from '../components/ResumenCasoExpediente'
import type { IncidentCaseFile } from '../types/historial'

export function PaginaExpedienteIncidente() {
  const params = useParams()
  const incidentId = Number(params.incidentId)
  const valid = Number.isFinite(incidentId) && incidentId > 0

  const caseFile = useQuery({
    queryKey: ['incidents', incidentId, 'case-file'],
    queryFn: () => fetchIncidentCaseFile(incidentId),
    enabled: valid,
    staleTime: 30_000,
  })

  const data = caseFile.data

  return (
    <DisenoApp bare onRefresh={() => void caseFile.refetch()}>
      {!valid ? <ErrorState message="Incidencia no válida." /> : null}
      {caseFile.isLoading ? <LoadingState /> : null}
      {caseFile.isError ? (
        <ErrorState message={caseFile.error instanceof Error ? caseFile.error.message : 'Error'} />
      ) : null}
      {data ? <ContenidoExpediente data={data} /> : null}
    </DisenoApp>
  )
}

function ContenidoExpediente({ data }: { data: IncidentCaseFile }) {
  const { incident, gestion, school, tracking } = data
  const schoolId = school.id

  return (
    <>
      <EncabezadoPagina
        icon={<FileText className="h-5 w-5" aria-hidden />}
        breadcrumb={
          <nav className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Link to="/history/schools" className="hover:text-blue-700 dark:hover:text-blue-300">
              Historial por colegio
            </Link>
            <ChevronRight className="h-3 w-3" aria-hidden />
            {schoolId ? (
              <Link
                to={`/history/schools/${schoolId}`}
                className="max-w-[16rem] truncate hover:text-blue-700 dark:hover:text-blue-300"
              >
                {school.local_educativo ?? `Colegio #${schoolId}`}
              </Link>
            ) : null}
            <ChevronRight className="h-3 w-3" aria-hidden />
            <span className="font-mono text-slate-700 dark:text-slate-200">
              {incident.display_code ?? incident.ticket_code ?? 'Sin ticket'}
            </span>
          </nav>
        }
        title={incident.ticket_code ? incident.ticket_code : 'Sin ticket'}
        badges={
          <>
            <CaseStatusBadge status={incident.case_status} />
            {incident.ticket_code ? (
              <Insignia tone="info">{incident.ticket_status ?? 'ABIERTO'}</Insignia>
            ) : (
              <Insignia tone="warning">Pendiente de ticket</Insignia>
            )}
            {incident.reincidencia.label ? <Insignia tone="neutral">{incident.reincidencia.label}</Insignia> : null}
          </>
        }
        description={[
          school.cid ? `CID ${school.cid}` : null,
          school.codigo_local,
          school.local_educativo,
          [school.distrito, school.provincia].filter(Boolean).join(', ') || null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            {schoolId ? (
              <EnlaceCabecera to={`/history/schools/${schoolId}`} icon={<History className="h-3.5 w-3.5" />}>
                Historial del colegio
              </EnlaceCabecera>
            ) : null}
            {schoolId ? (
              <EnlaceCabecera to={`/schools/${schoolId}`} icon={<School className="h-3.5 w-3.5" />}>
                Ficha maestra
              </EnlaceCabecera>
            ) : null}
            <Boton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" aria-hidden />
              Imprimir
            </Boton>
          </>
        }
      />

      <div className="mb-5 grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <BaldosaResumen label="Caída (fecha · hora)" icon={<TriangleAlert />} tone="danger">
          <ValorFechaHora value={incident.started_at} />
        </BaldosaResumen>
        <BaldosaResumen label="Recuperación (fecha · hora)" icon={<CircleCheck />} tone="success">
          {incident.recovered_at ? (
            <ValorFechaHora value={incident.recovered_at} hint={incident.same_day ? 'Mismo día' : undefined} />
          ) : (
            <span className="font-semibold text-red-700 dark:text-red-400">Sigue caída</span>
          )}
        </BaldosaResumen>
        <BaldosaResumen label="Duración" icon={<Clock3 />}>
          <span className="font-semibold tabular-nums">{incident.duration ?? '—'}</span>
        </BaldosaResumen>
        <BaldosaResumen label="Gestiones" icon={<Phone />} tone="info">
          <span className="font-semibold tabular-nums">{gestion.managements_count}</span>
          <span className="ml-1.5">
            <ContactOutcomeBadge classification={gestion.classification} label={gestion.classification_label} />
          </span>
        </BaldosaResumen>
        <BaldosaResumen label="Cerrado por" icon={<Lock />}>
          {tracking?.closed_at ? (
            <span className="flex flex-col">
              <span className="truncate font-semibold">{tracking.closed_by_name ?? '—'}</span>
              <span className="text-[11px] text-slate-500 tabular-nums">{formatDateTime(tracking.closed_at)}</span>
            </span>
          ) : (
            <span className="text-slate-400">Abierto</span>
          )}
        </BaldosaResumen>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <ResumenCasoExpediente data={data} />
          <EvidenciasCaso attachments={data.attachments ?? []} />
          <LineaTiempoCaso events={data.timeline} incidentId={incident.id} />
        </div>
        <LateralExpediente data={data} />
      </div>
    </>
  )
}
