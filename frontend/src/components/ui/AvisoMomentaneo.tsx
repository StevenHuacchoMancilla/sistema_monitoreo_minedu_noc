import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { cerrarAviso, useAvisoMomentaneo } from '../../lib/avisoMomentaneo'

export function AvisoMomentaneo() {
  const aviso = useAvisoMomentaneo()
  if (!aviso) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto flex max-w-lg items-start gap-3 rounded-2xl border border-sky-400/40 bg-slate-950/95 px-4 py-3 text-sm text-white shadow-2xl"
      >
        <p className="min-w-0 flex-1 leading-snug">
          {aviso.text}
          {aviso.href ? (
            <>
              {' '}
              <Link to={aviso.href} className="font-semibold text-sky-300 underline-offset-2 hover:underline" onClick={cerrarAviso}>
                Ir ahora
              </Link>
            </>
          ) : null}
        </p>
        <button type="button" className="text-slate-300 hover:text-white" aria-label="Cerrar aviso" onClick={cerrarAviso}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
