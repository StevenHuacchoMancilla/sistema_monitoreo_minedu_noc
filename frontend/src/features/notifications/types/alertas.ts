export type SlaAlertTicket = {
  incident_id: number
  ticket: string | null
  sla_label: string
  active: boolean
}

export type OperationalAlert = {
  id: string
  type: 'RECOVERY_PENDING_REVIEW' | 'RECOVERY_WITH_DISPATCH' | 'SLA_MONTH' | string
  severity: 'warning' | 'danger' | string
  title: string
  body: string
  incident_id: number
  school_id: number
  cid: string | null
  local_educativo: string | null
  codigo_local: string | null
  provincia: string | null
  recovered_at: string | null
  active_field_dispatch: boolean
  field_dispatch_status: string | null
  tracking_id?: number | null
  management_classification?: string | null
  management_classification_label?: string | null
  followup_status?: string | null
  href: string
  case_href?: string
  used_label?: string
  cap_label?: string
  remaining_label?: string
  over_label?: string | null
  level_hours?: number
  exceeded?: boolean
  half?: boolean
  tickets?: SlaAlertTicket[]
}

export type OperationalAlertsResponse = {
  data: OperationalAlert[]
  meta: {
    total: number
    with_dispatch: number
    pending_review: number
    sla?: number
  }
}
