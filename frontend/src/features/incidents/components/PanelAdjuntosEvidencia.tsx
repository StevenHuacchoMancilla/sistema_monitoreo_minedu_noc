import { useId, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Trash2, Upload } from 'lucide-react'
import { ApiError } from '../../../api/clienteHttp'
import { endpoints } from '../../../api/endpoints'
import { Boton } from '../../../components/ui/Boton'
import type { IncidentAttachment, IncidentDetail } from '../../../types/api'

function uploadErrorMessage(err: unknown, fileName: string): string {
  if (err instanceof ApiError) {
    if (err.status === 419) return `${fileName}: sesión expirada (CSRF). Recarga la página e intenta de nuevo.`
    if (err.status === 403) return `${fileName}: sin permiso para subir evidencias.`
    if (err.status === 413) return `${fileName}: archivo demasiado grande.`
    if (err.status === 502 || err.status === 503) return `${fileName}: el API no responde (${err.status}).`
    return `${fileName}: ${err.message}`
  }
  if (err instanceof Error) return `${fileName}: ${err.message}`
  return `${fileName}: error al subir`
}

function filesFromDataTransfer(data: DataTransfer | null): File[] {
  if (!data) return []
  const fromList = data.files ? Array.from(data.files) : []
  if (fromList.length > 0) return fromList

  const fromItems: File[] = []
  if (data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== 'file') continue
      const file = item.getAsFile()
      if (file) fromItems.push(file)
    }
  }
  return fromItems
}

function onlyImages(files: File[]): { images: File[]; rejected: boolean } {
  const images = files.filter(
    (file) => file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(file.name),
  )
  return { images, rejected: files.length > 0 && images.length === 0 }
}

export function PanelAdjuntosEvidencia({
  incidentId,
  attachments,
  readOnly,
}: {
  incidentId: number
  attachments: IncidentAttachment[]
  readOnly: boolean
}) {
  const client = useQueryClient()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  /** Lista local para que la UI muestre la foto al instante aunque el refetch tarde. */
  const [localExtra, setLocalExtra] = useState<IncidentAttachment[]>([])

  const visible = (() => {
    const byId = new Map<number, IncidentAttachment>()
    for (const item of [...localExtra, ...attachments]) {
      byId.set(item.id, item)
    }
    return Array.from(byId.values()).sort((a, b) => b.id - a.id)
  })()

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const uploaded: IncidentAttachment[] = []
      const failures: string[] = []
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        setProgress(`Subiendo ${i + 1} de ${files.length}…`)
        try {
          const res = await endpoints.uploadAttachment(incidentId, file)
          if (!res?.data?.id) {
            failures.push(`${file.name}: respuesta inválida del servidor`)
            continue
          }
          uploaded.push(res.data)
        } catch (err) {
          failures.push(uploadErrorMessage(err, file.name))
        }
      }
      return { uploaded, failures }
    },
    onSuccess: async ({ uploaded, failures }) => {
      setProgress(null)
      if (uploaded.length > 0) {
        setLocalExtra((prev) => [...uploaded, ...prev])
        client.setQueryData<IncidentDetail>(['incidents', incidentId], (prev) => {
          if (!prev) return prev
          return { ...prev, attachments: [...uploaded, ...(prev.attachments ?? [])] }
        })
        await client.invalidateQueries({ queryKey: ['incidents', incidentId] })
      }
      if (failures.length > 0) {
        setError(
          uploaded.length > 0
            ? `Se subieron ${uploaded.length}. Fallaron: ${failures.join(' · ')}`
            : failures.join(' · '),
        )
      } else {
        setError(null)
      }
    },
    onError: (err: unknown) => {
      setProgress(null)
      setError(err instanceof Error ? err.message : 'No se pudieron subir las imágenes.')
    },
  })

  const remove = useMutation({
    mutationFn: (attachmentId: number) => endpoints.deleteAttachment(incidentId, attachmentId),
    onSuccess: async (_res, attachmentId) => {
      setError(null)
      setLocalExtra((prev) => prev.filter((a) => a.id !== attachmentId))
      client.setQueryData<IncidentDetail>(['incidents', incidentId], (prev) => {
        if (!prev) return prev
        return {
          ...prev,
          attachments: (prev.attachments ?? []).filter((a) => a.id !== attachmentId),
        }
      })
      await client.invalidateQueries({ queryKey: ['incidents', incidentId] })
    },
    onError: (err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo eliminar.'),
  })

  const onPick = (files: File[]) => {
    if (files.length === 0) return
    setError(null)
    upload.mutate(files)
  }

  const acceptDroppedFiles = (data: DataTransfer | null) => {
    const { images, rejected } = onlyImages(filesFromDataTransfer(data))
    if (rejected) {
      setError('Solo se aceptan imágenes JPG, PNG, WEBP o GIF.')
      return
    }
    onPick(images)
  }

  const resetDrag = () => {
    dragDepth.current = 0
    setDragOver(false)
  }

  return (
    <section
      className={`rounded-xl border bg-white p-4 transition-colors dark:bg-slate-900 ${
        dragOver
          ? 'border-sky-500 ring-2 ring-sky-400/40 dark:border-sky-400'
          : 'border-slate-200 dark:border-slate-800'
      }`}
      onDragEnter={(event) => {
        if (readOnly || upload.isPending) return
        event.preventDefault()
        event.stopPropagation()
        dragDepth.current += 1
        setDragOver(true)
      }}
      onDragOver={(event) => {
        if (readOnly || upload.isPending) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'copy'
        if (!dragOver) setDragOver(true)
      }}
      onDragLeave={(event) => {
        if (readOnly) return
        event.preventDefault()
        event.stopPropagation()
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragOver(false)
      }}
      onDrop={(event) => {
        if (readOnly) return
        event.preventDefault()
        event.stopPropagation()
        resetDrag()
        if (upload.isPending) return
        acceptDroppedFiles(event.dataTransfer)
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-900 dark:text-slate-100">
            <ImagePlus className="h-4 w-4" aria-hidden />
            Evidencias (imagen)
          </h3>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Arrastra las fotos aquí o usa el botón. JPG, PNG, WEBP o GIF · máx. 5 MB c/u.
          </p>
        </div>
        {!readOnly ? (
          <>
            <input
              id={inputId}
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
              multiple
              className="sr-only"
              onChange={(event) => {
                // FileList es live: si se limpia value antes de copiar, length queda 0
                // y la subida sale en silencio (Chrome/Edge en Windows).
                const files = event.target.files ? Array.from(event.target.files) : []
                event.target.value = ''
                onPick(files)
              }}
            />
            <Boton
              type="button"
              size="sm"
              variant="secondary"
              loading={upload.isPending}
              disabled={upload.isPending}
              onClick={() => inputRef.current?.click()}
              aria-controls={inputId}
            >
              {upload.isPending ? progress ?? 'Subiendo…' : 'Subir imágenes'}
            </Boton>
          </>
        ) : null}
      </div>

      {!readOnly ? (
        <button
          type="button"
          disabled={upload.isPending}
          onClick={() => inputRef.current?.click()}
          className={`mb-3 flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-6 text-center transition-colors ${
            dragOver
              ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-200'
              : 'border-slate-300 bg-slate-50/70 text-slate-500 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-950/40 dark:hover:border-slate-500'
          } disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <Upload className="h-5 w-5" aria-hidden />
          <span className="text-[13px] font-medium">
            {upload.isPending
              ? progress ?? 'Subiendo…'
              : dragOver
                ? 'Suelta para subir'
                : 'Suelta las imágenes aquí'}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            También puedes hacer clic o usar el botón Subir imágenes
          </span>
        </button>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="text-[13px] text-slate-500">Sin evidencias cargadas.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <li
              key={item.id}
              className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <a href={item.url} target="_blank" rel="noreferrer" className="block bg-slate-50 dark:bg-slate-950">
                <img
                  src={item.url}
                  alt={item.original_name}
                  className="h-36 w-full object-cover"
                  loading="lazy"
                />
              </a>
              <div className="flex items-start justify-between gap-2 px-2.5 py-2">
                <div className="min-w-0">
                  <p
                    className="truncate text-[12px] font-medium text-slate-800 dark:text-slate-100"
                    title={item.original_name}
                  >
                    {item.original_name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {item.uploaded_by ?? 'Usuario'}
                    {item.size ? ` · ${(item.size / 1024).toFixed(0)} KB` : ''}
                  </p>
                </div>
                {!readOnly ? (
                  <button
                    type="button"
                    title="Eliminar"
                    aria-label={`Eliminar ${item.original_name}`}
                    disabled={remove.isPending}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/40"
                    onClick={() => remove.mutate(item.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
