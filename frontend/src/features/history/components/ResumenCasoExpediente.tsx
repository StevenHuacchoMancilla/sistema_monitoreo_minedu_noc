import { FileText } from 'lucide-react'
import { formatDateTime } from '../../../lib/fechaHora'
import type { IncidentCaseFile } from '../types/historial'
import { CampoExpediente, NotaCaso, PanelExpediente } from './marcoExpediente'

export function ResumenCasoExpediente({ data }: { data: IncidentCaseFile }) {
  const { gestion, recovery, tracking } = data
  const notes: Array<{ label: string; text: string | null | undefined }> = [
    { label: 'Motivo de la caída', text: gestion.outage_text },
    { label: 'Detalle de la gestión', text: gestion.detail_text },
    { label: 'Diagnóstico', text: gestion.diagnosis },
    { label: 'Causa', text: gestion.cause },
    { label: 'Motivo de recuperación', text: recovery.recovery_note },
    { label: 'Nota de cierre (Tracking)', text: tracking?.closing_note },
    { label: 'Resultado del contacto', text: gestion.contact_result },
    { label: 'Evidencias / observaciones', text: gestion.evidence_observations },
  ]
  const filled = notes.filter((n) => n.text && n.text.trim() !== '')

  return (
    <PanelExpediente title="Resumen del caso" icon={<FileText className="h-4 w-4" />}>
      <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <CampoExpediente label="Seguimiento" value={data.incident.followup_label} />
        <CampoExpediente label="PEXT / PINT" value={gestion.scope} />
        <CampoExpediente label="Área responsable" value={gestion.responsible_area} />
        <CampoExpediente label="Ticket GLPI" value={gestion.glpi_ticket} />
        <CampoExpediente
          label="Último contacto"
          value={gestion.last_contact_at ? formatDateTime(gestion.last_contact_at) : null}
          truncate={false}
        />
        <CampoExpediente
          label="Revisión recuperación"
          value={recovery.review_label ?? (recovery.requires_review ? 'Pendiente' : null)}
        />
        <CampoExpediente label="Recuperó en gestión" value={recovery.recovered_while_managing ? 'Sí' : 'No'} />
      </dl>
      {filled.length === 0 ? (
        <p className="text-[13px] text-slate-500">Aún no se registraron motivos ni notas para esta incidencia.</p>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {filled.map((n) => (
            <NotaCaso key={n.label} label={n.label} text={n.text as string} />
          ))}
        </div>
      )}
    </PanelExpediente>
  )
}
