import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleX, Eye, ImageDown, MessageSquareText, RefreshCw, ScrollText, Search, SquarePen, Trash2, Wrench } from 'lucide-react'
import { DisenoApp } from '../../../layouts/DisenoApp'
import { EncabezadoPagina } from '../../../components/ui/EncabezadoPagina'
import { TarjetaFiltro } from '../../../components/ui/TarjetaFiltro'
import { Boton } from '../../../components/ui/Boton'
import { BotonIcono } from '../../../components/ui/BotonIcono'
import { DialogoConfirmar } from '../../../components/ui/DialogoConfirmar'
import { DialogoCerrarConFecha } from '../../../components/ui/DialogoCerrarConFecha'
import { FormField, Input, Select } from '../../../components/ui/ControlesFormulario'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/Estados'
import { DataTableContainer } from '../../../components/ui/MarcoTablaDatos'
import { endpoints } from '../../../api/endpoints'
import { usePermisos } from '../../auth/hooks/usePermisos'
import { P } from '../../auth/permisos'
import { inputClassName } from '../../../lib/tokensUi'
import {
  PanelComentariosIncidente,
  type ComentariosPanelState,
} from '../components/PanelComentariosIncidente'
import { ModalGestionIncidente } from '../components/ModalGestionIncidente'
import { descargarTicketMantenimientoPng } from '../lib/descargarTicketMantenimientoPng'
import type { MaintenanceTicket } from '../types/mantenimiento'
import { limaDateTime } from '../types/mantenimiento'

type Tab = 'ABIERTO' | 'CERRADO'

function schoolLabel(row: MaintenanceTicket): string {
  const name = (row.local_educativo || row.school_name || '').trim()
  if (!name || /^\d+$/.test(name)) {
    return row.local_educativo && !/^\d+$/.test(row.local_educativo.trim())
      ? row.local_educativo.trim()
      : name || '—'
  }
  return name
}

export function PaginaMantenimiento() {
  const { can } = usePermisos()
  const canManage = can(P.incidentsManage)
  const client = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() =>
    searchParams.get('tab') === 'finalizados' ? 'CERRADO' : 'ABIERTO',
  )
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [manageId, setManageId] = useState<number | null>(null)
  const [comentariosPanel, setComentariosPanel] = useState<ComentariosPanelState | null>(null)
  const [deleteRow, setDeleteRow] = useState<MaintenanceTicket | null>(null)
  const [closeTarget, setCloseTarget] = useState<MaintenanceTicket | null>(null)
  const [pngBusy, setPngBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const next = tab === 'CERRADO' ? 'finalizados' : 'abiertos'
    if (searchParams.get('tab') !== next) {
      setSearchParams(tab === 'CERRADO' ? { tab: 'finalizados' } : {}, { replace: true })
    }
  }, [tab, searchParams, setSearchParams])

  const list = useQuery({
    queryKey: ['maintenance', tab, search, page, perPage],
    queryFn: () =>
      endpoints.listMaintenance({
        status: tab,
        q: search || undefined,
        page,
        per_page: perPage,
      }),
  })

  const rows = useMemo(
    () => (list.data?.data ?? []) as unknown as MaintenanceTicket[],
    [list.data],
  )
  const meta = list.data?.meta

  const closeTicket = useMutation({
    mutationFn: (payload: { incidentId: number; closedAt?: string }) =>
      endpoints.closeIncidentTicket(payload.incidentId, 'Cierre de mantenimiento', true, payload.closedAt),
    onSuccess: async () => {
      setError(null)
      setCloseTarget(null)
      await client.invalidateQueries({ queryKey: ['maintenance'] })
      await client.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo cerrar el ticket.'),
  })

  const deleteTicket = useMutation({
    mutationFn: (incidentId: number) => endpoints.deleteIncidentMaintenance(incidentId),
    onSuccess: async () => {
      setError(null)
      setDeleteRow(null)
      await client.invalidateQueries({ queryKey: ['maintenance'] })
      await client.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo eliminar el mantenimiento.'),
  })

  const applySearch = () => {
    setSearch(q.trim())
    setPage(1)
  }

  return (
    <DisenoApp bare>
      <div className="min-w-0 space-y-5">
        <EncabezadoPagina
          icon={<Wrench className="h-5 w-5" />}
          title="Mantenimientos"
          description={
            tab === 'ABIERTO'
              ? 'Preventivos y mantenimientos abiertos. Completa el detalle de evento y cierra al terminar.'
              : 'Histórico cerrado. NOC cierre indica quién cerró cada uno. Puedes regenerar la imagen del ticket.'
          }
          breadcrumb={
            <p className="text-xs font-medium text-slate-500">
              NOC Loreto <span className="text-slate-300">/</span> Mantenimientos
            </p>
          }
          actions={
            <Boton type="button" onClick={() => void list.refetch()}>
              <RefreshCw className="h-4 w-4" />
              Refrescar
            </Boton>
          }
        />

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === 'ABIERTO'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
            onClick={() => {
              setTab('ABIERTO')
              setPage(1)
            }}
          >
            Abiertos{meta ? ` · ${meta.open_count}` : ''}
          </button>
          <button
            type="button"
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === 'CERRADO'
                ? 'bg-slate-800 text-white shadow-sm dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
            onClick={() => {
              setTab('CERRADO')
              setPage(1)
            }}
          >
            Finalizados{meta ? ` · ${meta.closed_count}` : ''}
          </button>
        </div>

        <TarjetaFiltro
          actions={
            <Boton type="button" onClick={applySearch}>
              <Search className="h-4 w-4" />
              Buscar
            </Boton>
          }
        >
          <FormField label="Buscar" className="sm:col-span-2 lg:col-span-3 xl:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input
                className="pl-9"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applySearch()
                }}
                placeholder="CID o TSS"
              />
            </div>
          </FormField>
          <FormField label="Por página" className="xl:col-span-1">
            <Select
              value={String(perPage)}
              onChange={(e) => {
                setPerPage(Number(e.target.value))
                setPage(1)
              }}
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </Select>
          </FormField>
          <FormField label="Estado" className="xl:col-span-1">
            <Input
              className={`${inputClassName} cursor-default bg-slate-50 dark:bg-slate-950`}
              readOnly
              value={tab === 'ABIERTO' ? 'Abiertos' : 'Finalizados'}
            />
          </FormField>
        </TarjetaFiltro>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {list.isLoading ? <LoadingState /> : null}
        {list.isError ? <ErrorState message={list.error instanceof Error ? list.error.message : 'Error'} /> : null}

        {!list.isLoading && !list.isError && rows.length === 0 ? (
          <EmptyState
            title="Sin mantenimientos"
            description={
              tab === 'ABIERTO'
                ? 'Los preventivos y mantenimientos abiertos aparecerán aquí.'
                : 'Aún no hay mantenimientos finalizados.'
            }
          />
        ) : null}

        {rows.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tab === 'ABIERTO' ? 'Lista abierta' : 'Lista finalizada'}
                </h2>
                <p className="text-[12px] text-slate-500">
                  {meta?.total ?? rows.length} ticket{(meta?.total ?? rows.length) === 1 ? '' : 's'}
                  {search ? ` · filtro “${search}”` : ''}
                </p>
              </div>
            </div>
            <DataTableContainer>
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-900 text-[11px] uppercase tracking-wide text-white">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-3">Ticket</th>
                    <th className="whitespace-nowrap px-3 py-3">Tipo</th>
                    <th className="min-w-[12rem] px-3 py-3">Colegio</th>
                    <th className="whitespace-nowrap px-3 py-3">CID / TSS</th>
                    <th className="whitespace-nowrap px-3 py-3">Técnico</th>
                    <th className="whitespace-nowrap px-3 py-3">{tab === 'ABIERTO' ? 'Apertura' : 'Cierre'}</th>
                    <th className="whitespace-nowrap px-3 py-3">{tab === 'ABIERTO' ? 'NOC apertura' : 'NOC cierre'}</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const school = schoolLabel(row)
                    return (
                      <tr key={row.id} className="border-t border-slate-100 align-top dark:border-slate-800">
                        <td className="px-3 py-3 font-mono text-[12px] font-semibold text-slate-900 dark:text-slate-100">
                          <span className="block max-w-[14rem] break-all">{row.ticket_code}</span>
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-flex rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200">
                            {row.kind_label}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                          <div className="max-w-[16rem] font-medium" title={school}>
                            {school}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {[row.province, row.district].filter(Boolean).join(' / ') || '—'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-[12px]">
                          {row.cid || '—'}
                          <span className="text-slate-400"> / </span>
                          {row.tss || '—'}
                        </td>
                        <td className="px-3 py-3 text-[12px] text-slate-700 dark:text-slate-300">
                          <div>{row.technician_name || '—'}</div>
                          {row.technician_phone ? (
                            <div className="mt-0.5 text-[11px] text-slate-500">{row.technician_phone}</div>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-[12px] text-slate-600 dark:text-slate-400">
                          {limaDateTime(tab === 'ABIERTO' ? row.opened_at : row.closed_at)}
                        </td>
                        <td className="px-3 py-3 text-[12px] font-medium text-slate-700 dark:text-slate-200">
                          {tab === 'ABIERTO' ? row.opened_by_name || '—' : row.closed_by_name || '—'}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex max-w-[18rem] flex-wrap items-center justify-end gap-1.5 sm:max-w-none">
                            {row.incident_id ? (
                              <>
                                <BotonIcono
                                  label="Ver detalle (comentarios y fotos)"
                                  onClick={() =>
                                    setComentariosPanel({
                                      incidentId: row.incident_id!,
                                      kind: 'detalle',
                                      cid: row.cid,
                                      local: school,
                                      ticket: row.ticket_code,
                                    })
                                  }
                                  className="!size-8 text-sky-700 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none dark:text-sky-300"
                                >
                                  <MessageSquareText className="h-4 w-4" aria-hidden />
                                </BotonIcono>
                                <BotonIcono
                                  label="Ver detalle de evento"
                                  onClick={() =>
                                    setComentariosPanel({
                                      incidentId: row.incident_id!,
                                      kind: 'evento',
                                      cid: row.cid,
                                      local: school,
                                      ticket: row.ticket_code,
                                    })
                                  }
                                  className="!size-8 text-violet-700 focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:outline-none dark:text-violet-300"
                                >
                                  <ScrollText className="h-4 w-4" aria-hidden />
                                </BotonIcono>
                                <BotonIcono
                                  label={tab === 'ABIERTO' && canManage ? 'Editar' : 'Ver'}
                                  onClick={() => setManageId(row.incident_id)}
                                  className="!size-8 text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:text-blue-300"
                                >
                                  {tab === 'ABIERTO' && canManage ? (
                                    <SquarePen className="h-4 w-4" aria-hidden />
                                  ) : (
                                    <Eye className="h-4 w-4" aria-hidden />
                                  )}
                                </BotonIcono>
                              </>
                            ) : null}
                            <BotonIcono
                              label="Descargar imagen"
                              disabled={pngBusy === row.ticket_code}
                              onClick={() => {
                                setPngBusy(row.ticket_code)
                                void descargarTicketMantenimientoPng(row)
                                  .catch((err: unknown) =>
                                    setError(err instanceof Error ? err.message : 'No se pudo generar la imagen.'),
                                  )
                                  .finally(() => setPngBusy(null))
                              }}
                              className="!size-8 text-teal-700 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none dark:text-teal-300"
                            >
                              <ImageDown className="h-4 w-4" aria-hidden />
                            </BotonIcono>
                            {tab === 'ABIERTO' && canManage && row.incident_id ? (
                              <BotonIcono
                                label="Cerrar ticket"
                                disabled={closeTicket.isPending && closeTicket.variables?.incidentId === row.incident_id}
                                onClick={() => setCloseTarget(row)}
                                className="!size-8 text-red-600 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none dark:text-red-400"
                              >
                                <CircleX className="h-4 w-4" aria-hidden />
                              </BotonIcono>
                            ) : null}
                            {canManage && row.incident_id ? (
                              <BotonIcono
                                label="Eliminar"
                                disabled={deleteTicket.isPending && deleteTicket.variables === row.incident_id}
                                onClick={() => setDeleteRow(row)}
                                className="!size-8 text-rose-700 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none dark:text-rose-400"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </BotonIcono>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </DataTableContainer>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
              <p className="text-sm text-slate-500">
                Página {meta?.page ?? page} / {meta?.last_page ?? 1} · {meta?.total ?? rows.length} tickets
              </p>
              <div className="flex gap-2">
                <Boton type="button" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Anterior
                </Boton>
                <Boton
                  type="button"
                  size="sm"
                  disabled={page >= (meta?.last_page ?? 1)}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </Boton>
              </div>
            </div>
          </section>
        ) : null}
      </div>

      {comentariosPanel ? (
        <PanelComentariosIncidente
          panel={comentariosPanel}
          onClose={() => setComentariosPanel(null)}
          showEvidence
        />
      ) : null}

      {manageId != null ? (
        <ModalGestionIncidente
          incidentId={manageId}
          initialTab={canManage ? 'management' : 'summary'}
          readOnly={!canManage}
          onClose={() => {
            setManageId(null)
            void client.invalidateQueries({ queryKey: ['maintenance'] })
          }}
        />
      ) : null}

      <DialogoCerrarConFecha
        open={closeTarget !== null}
        title="Cerrar mantenimiento"
        description={
          closeTarget
            ? `Se cerrará el mantenimiento ${closeTarget.ticket_code}${
                closeTarget.cid ? ` · CID ${closeTarget.cid}` : ''
              }${closeTarget.local_educativo ? ` · ${closeTarget.local_educativo}` : ''}.`
            : undefined
        }
        confirmLabel="Cerrar"
        loading={closeTicket.isPending}
        error={closeTicket.error instanceof Error ? closeTicket.error.message : null}
        onClose={() => {
          if (!closeTicket.isPending) setCloseTarget(null)
        }}
        onConfirm={(closedAt) => {
          if (!closeTarget?.incident_id) return
          closeTicket.mutate({ incidentId: closeTarget.incident_id, closedAt })
        }}
      />

      <DialogoConfirmar
        open={deleteRow !== null}
        title="Eliminar mantenimiento"
        description={
          deleteRow
            ? `Se eliminará el ticket ${deleteRow.ticket_code}${
                deleteRow.cid ? ` · CID ${deleteRow.cid}` : ''
              }${deleteRow.tss ? ` · TSS ${deleteRow.tss}` : ''}. Úsalo para quitar duplicados o altas por error. Esta acción no se puede deshacer.`
            : undefined
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        tone="danger"
        loading={deleteTicket.isPending}
        onClose={() => {
          if (!deleteTicket.isPending) setDeleteRow(null)
        }}
        onConfirm={() => {
          if (!deleteRow?.incident_id) return
          deleteTicket.mutate(deleteRow.incident_id)
        }}
      />
    </DisenoApp>
  )
}
