import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

/**
 * Internacionalización (i18next + react-i18next).
 *
 * - Idiomas: español de España (por defecto), inglés y gallego.
 * - Un fichero JSON por idioma y espacio de nombres en `locales/<idioma>/<ns>.json`.
 *   El español va en el bundle principal (es el idioma de reserva); el resto se carga bajo demanda.
 * - Las claves están tipadas a partir del español (ver `i18next.d.ts`); `scripts/check-i18n.mjs`
 *   comprueba en CI que los tres idiomas tienen exactamente las mismas claves.
 */

export const LANGUAGES = [
  { code: 'es', name: 'Español', intl: 'es-ES' },
  { code: 'en', name: 'English', intl: 'en' },
  { code: 'gl', name: 'Galego', intl: 'gl-ES' },
] as const

export type Language = (typeof LANGUAGES)[number]['code']
export const DEFAULT_LANGUAGE: Language = 'es'
const STORAGE_KEY = 'yt-music-language'

const esModules = import.meta.glob<{ default: Record<string, unknown> }>('./locales/es/*.json', { eager: true })
const lazyModules = import.meta.glob<{ default: Record<string, unknown> }>(['./locales/en/*.json', './locales/gl/*.json'])

function nsOf(path: string): string {
  return path.replace(/^.*\/([^/]+)\.json$/, '$1')
}

const esResources: Record<string, Record<string, unknown>> = {}
for (const [path, mod] of Object.entries(esModules)) esResources[nsOf(path)] = mod.default
export const NAMESPACES = Object.keys(esResources)

function isLanguage(v: string | null | undefined): v is Language {
  return !!v && LANGUAGES.some((l) => l.code === v)
}

/** Idioma guardado o, si no hay, el primero de navigator.languages que soportemos. */
export function detectLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isLanguage(saved)) return saved
  } catch {
    // sin almacenamiento
  }
  const prefs = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : []
  for (const tag of prefs) {
    const base = (tag || '').toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return DEFAULT_LANGUAGE
}

async function loadLanguage(lng: Language): Promise<void> {
  if (lng === 'es' || i18n.hasResourceBundle(lng, 'common')) return
  const entries = Object.entries(lazyModules).filter(([p]) => p.startsWith(`./locales/${lng}/`))
  const mods = await Promise.all(entries.map(async ([p, load]) => [nsOf(p), (await load()).default] as const))
  for (const [ns, data] of mods) i18n.addResourceBundle(lng, ns, data, true, true)
}

/** Etiqueta BCP 47 para Intl según el idioma activo. */
export function intlLocale(lng: string = i18n.language): string {
  return LANGUAGES.find((l) => l.code === lng)?.intl ?? 'es-ES'
}

function applyDocumentLanguage(lng: string): void {
  document.documentElement.lang = intlLocale(lng)
}

export async function initI18n(): Promise<void> {
  const lng = detectLanguage()
  await i18n.use(initReactI18next).init({
    lng: 'es',
    fallbackLng: 'es',
    supportedLngs: LANGUAGES.map((l) => l.code),
    ns: NAMESPACES,
    defaultNS: 'common',
    resources: { es: esResources },
    partialBundledLanguages: true,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })
  i18n.on('languageChanged', applyDocumentLanguage)
  if (lng !== 'es') {
    try {
      await loadLanguage(lng)
    } catch {
      // sin red y sin caché: quedarse en español
    }
  }
  await i18n.changeLanguage(lng)
  applyDocumentLanguage(i18n.language)
}

export async function setLanguage(lng: Language): Promise<void> {
  await loadLanguage(lng)
  try {
    localStorage.setItem(STORAGE_KEY, lng)
  } catch {
    // ignorar
  }
  await i18n.changeLanguage(lng)
}

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE
}

export { i18n }
export default i18n
