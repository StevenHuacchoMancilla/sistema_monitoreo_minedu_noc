import { Activity, School, UserRound, Users } from 'lucide-react'
import { PrtgStatusBadge } from '../../../components/monitoring/InsigniasEstado'
import { formatDateTime } from '../../../lib/fechaHora'
import type { IncidentCaseFile } from '../types/historial'
import { CampoExpediente, PanelExpediente } from './marcoExpediente'

export function LateralExpediente({ data }: { data: IncidentCaseFile }) {
  const { school, prtg } = data

  return (
    <aside className="min-w-0 space-y-5">
      <PanelExpediente title="Participantes" icon={<Users className="h-4 w-4" />}>
        {data.participants.length === 0 ? (
          <p className="text-[13px] text-slate-500">Solo hay eventos automáticos del sistema.</p>
        ) : (
          <ul className="space-y-2.5">
            {data.participants.map((p) => (
              <li key={p.name} className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <UserRound className="h-3.5 w-3.5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {p.roles.join(' · ')} · {p.events} evento{p.events === 1 ? '' : 's'}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-400">Último: {formatDateTime(p.last_at)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PanelExpediente>

      <PanelExpediente title="Colegio y red" icon={<School className="h-4 w-4" />}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          <CampoExpediente label="CID" value={school.cid} />
          <CampoExpediente label="Código local" value={school.codigo_local} />
          <CampoExpediente label="Tecnología" value={school.tecnologia} />
          <CampoExpediente label="Ámbito" value={school.ambito} />
          <CampoExpediente label="Energía" value={school.energy_type} />
          <CampoExpediente label="Capacidad" value={school.capacidad_mbps ? `${school.capacidad_mbps} Mbps` : null} />
          <CampoExpediente label="Nodo / POP" value={school.nodo_pop} />
          <CampoExpediente label="Distrito" value={school.distrito} />
          <CampoExpediente label="Equipo PRTG" value={school.prtg_device_name} wide />
        </dl>
      </PanelExpediente>

      <PanelExpediente title="Monitoreo PRTG actual" icon={<Activity className="h-4 w-4" />}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          <CampoExpediente label="Estado" value={<PrtgStatusBadge status={prtg.estado} />} />
          <CampoExpediente label="Sensor" value={prtg.sensor_objid != null ? String(prtg.sensor_objid) : null} />
          <CampoExpediente label="Texto" value={prtg.estado_texto} wide />
          <CampoExpediente label="Última lectura" value={formatDateTime(prtg.last_check)} wide truncate={false} />
        </dl>
      </PanelExpediente>
    </aside>
  )
}
