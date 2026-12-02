import { useEffect, useState } from 'react'

export type AvisoMomentaneo = {
  id: number
  text: string
  href?: string
}

const listeners = new Set<(aviso: AvisoMomentaneo | null) => void>()
let current: AvisoMomentaneo | null = null
let timer = 0

export function publicarAviso(text: string, href?: string) {
  current = { id: Date.now(), text, href }
  listeners.forEach((listener) => listener(current))
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    current = null
    listeners.forEach((listener) => listener(null))
  }, 7000)
}

export function cerrarAviso() {
  window.clearTimeout(timer)
  current = null
  listeners.forEach((listener) => listener(null))
}

export function useAvisoMomentaneo() {
  const [aviso, setAviso] = useState<AvisoMomentaneo | null>(current)
  useEffect(() => {
    listeners.add(setAviso)
    return () => {
      listeners.delete(setAviso)
    }
  }, [])
  return aviso
}
