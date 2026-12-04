export const THEME_STORAGE_KEY = 'noc.theme'

export const THEMES = [
  {
    id: 'grafito',
    label: 'Grafito',
    hint: 'Tema principal',
    principal: true,
    dark: true,
    swatch: '#2563EB',
    accent: '#60A5FA',
    paper: '#10131A',
  },
  {
    id: 'obsidiana',
    label: 'Obsidiana',
    hint: 'Negro técnico',
    principal: false,
    dark: true,
    swatch: '#2563EB',
    accent: '#3B82F6',
    paper: '#09090B',
  },
  {
    id: 'medianoche',
    label: 'Medianoche',
    hint: 'Azul pizarra',
    principal: false,
    dark: true,
    swatch: '#0284C7',
    accent: '#38BDF8',
    paper: '#0B1120',
  },
  {
    id: 'cobalto',
    label: 'Cobalto',
    hint: 'Azul eléctrico',
    principal: false,
    dark: true,
    swatch: '#4F46E5',
    accent: '#818CF8',
    paper: '#0D101B',
  },
  {
    id: 'oceano',
    label: 'Océano',
    hint: 'Cian marino',
    principal: false,
    dark: true,
    swatch: '#0891B2',
    accent: '#22D3EE',
    paper: '#09151E',
  },
  {
    id: 'pino',
    label: 'Pino',
    hint: 'Noche verde',
    principal: false,
    dark: true,
    swatch: '#059669',
    accent: '#34D399',
    paper: '#0B1412',
  },
  {
    id: 'titanio',
    label: 'Titanio',
    hint: 'Gris cálido',
    principal: false,
    dark: true,
    swatch: '#2563EB',
    accent: '#A8A29E',
    paper: '#141413',
  },
  {
    id: 'indigo',
    label: 'Índigo',
    hint: 'Zafiro suave',
    principal: false,
    dark: true,
    swatch: '#3B82F6',
    accent: '#7DD3FC',
    paper: '#0F111A',
  },
  {
    id: 'contraste',
    label: 'Contraste',
    hint: 'Lectura AAA',
    principal: false,
    dark: true,
    swatch: '#1D4ED8',
    accent: '#93C5FD',
    paper: '#07090D',
  },
  {
    id: 'claro',
    label: 'Claro',
    hint: 'Superficie de día',
    principal: false,
    dark: false,
    swatch: '#2563EB',
    accent: '#0F172A',
    paper: '#F8FAFC',
  },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

export function themeById(id: string | null | undefined) {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]
}

export function readStoredTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'dark' || raw === 'system') return 'grafito'
    if (raw === 'light') return 'claro'
    if (THEMES.some((theme) => theme.id === raw)) return raw as ThemeId
  } catch {
    /* ignore */
  }
  return 'grafito'
}

export function applyTheme(id: ThemeId): void {
  const theme = themeById(id)
  const root = document.documentElement
  root.dataset.theme = theme.id
  root.classList.toggle('dark', theme.dark)
  root.style.colorScheme = theme.dark ? 'dark' : 'light'
}
