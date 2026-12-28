import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import i18n from '../i18n'
import { resolveSkin, type SkinId } from '../components/player/skins/skins'

/**
 * Tema de la app.
 * - Esquema: 'system' (sin valor guardado, <meta color-scheme="light dark">), 'light' o 'dark'.
 * - Paleta: data-theme en <html>.
 * - Color dinámico: tiñe el acento con el color dominante de la carátula actual.
 * - Efectos: desenfoques/animaciones decorativas (se pueden desactivar).
 * El script inline de index.html aplica todo esto antes del primer pintado.
 */

export type ColorScheme = 'system' | 'light' | 'dark'
export type ThemeId = 'red' | 'ocean' | 'forest' | 'sunset' | 'violet' | 'rose' | 'amoled' | 'contrast'

interface ThemeInfo { id: ThemeId; readonly name: string; swatch: string; readonly description?: string }

/** Nombre y descripción se traducen al leerlos (getters con el idioma activo). */
function themeInfo(id: ThemeId, swatch: string, withDescription = false): ThemeInfo {
  return {
    id,
    swatch,
    get name() { return i18n.t(`common:themes.${id}.name`) },
    get description() { return withDescription ? i18n.t(`common:themes.${id}.description` as 'common:themes.amoled.description') : undefined },
  }
}

export const THEMES: ThemeInfo[] = [
  themeInfo('red', 'oklch(60% 0.21 25)'),
  themeInfo('ocean', 'oklch(62% 0.16 232)'),
  themeInfo('forest', 'oklch(62% 0.14 152)'),
  themeInfo('sunset', 'linear-gradient(135deg, oklch(70% 0.18 48), oklch(62% 0.2 5))'),
  themeInfo('violet', 'oklch(60% 0.2 300)'),
  themeInfo('rose', 'oklch(64% 0.19 355)'),
  themeInfo('amoled', 'linear-gradient(135deg, #000 55%, oklch(60% 0.2 25))', true),
  themeInfo('contrast', 'linear-gradient(135deg, #000 50%, oklch(88% 0.17 95) 50%)', true),
]

const K_SCHEME = 'yt-color-scheme'
const K_THEME = 'yt-theme'
const K_DYNAMIC = 'yt-dynamic-color'
const K_DYN_HC = 'yt-dynamic-hc'
const K_EFFECTS = 'yt-effects'
const K_VISUALIZER = 'yt-visualizer'
const K_SKIN = 'yt-player-skin'

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function safeSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Sin almacenamiento: el tema se aplica igualmente en esta sesión
  }
}

function metaScheme(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]')
}

function readScheme(): ColorScheme {
  const v = safeGet(K_SCHEME)
  return v === 'light' || v === 'dark' ? v : 'system'
}

function applyScheme(scheme: ColorScheme): void {
  const meta = metaScheme()
  if (meta) meta.content = scheme === 'system' ? 'light dark' : scheme
}

function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme
}

function applyDynamic(on: boolean): void {
  if (on) document.documentElement.dataset.dynamic = ''
  else delete document.documentElement.dataset.dynamic
}

function applyEffects(on: boolean): void {
  if (on) delete document.documentElement.dataset.effects
  else document.documentElement.dataset.effects = 'off'
}

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

// ---------- Extracción de color dominante ----------

function srgbToLinear(c: number): number {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** sRGB (0..255) → OKLCH. Devuelve [L 0..1, C, H grados]. */
export function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.sqrt(A * A + B * B)
  let H = (Math.atan2(B, A) * 180) / Math.PI
  if (H < 0) H += 360
  return [L, C, H]
}

const colorCache = new Map<string, [number, number] | null>()

/**
 * Tono y croma dominantes "vivos" de una imagen (promedio circular de tonos
 * ponderado por croma). null si la imagen no permite leer píxeles (CORS) o es gris.
 */
export async function extractAccent(url: string): Promise<[number, number] | null> {
  if (colorCache.has(url)) return colorCache.get(url) ?? null
  const result = await new Promise<[number, number] | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      try {
        const size = 32
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, size, size)
        const data = ctx.getImageData(0, 0, size, size).data
        let x = 0
        let y = 0
        let wSum = 0
        let cSum = 0
        for (let i = 0; i < data.length; i += 4) {
          const [L, C, H] = rgbToOklch(data[i], data[i + 1], data[i + 2])
          if (L < 0.18 || L > 0.95 || C < 0.04) continue
          const w = C * C
          const rad = (H * Math.PI) / 180
          x += Math.cos(rad) * w
          y += Math.sin(rad) * w
          wSum += w
          cSum += C * w
        }
        if (wSum === 0) return resolve(null)
        let h = (Math.atan2(y, x) * 180) / Math.PI
        if (h < 0) h += 360
        const c = Math.min(0.22, Math.max(0.1, (cSum / wSum) * 1.1))
        resolve([Math.round(h), Math.round(c * 1000) / 1000])
      } catch {
        resolve(null) // canvas "tainted" por CORS
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
  colorCache.set(url, result)
  return result
}

// ---------- Contexto ----------

export interface ThemeApi {
  scheme: ColorScheme
  resolvedDark: boolean
  setScheme: (s: ColorScheme) => void
  /** Conmutador de dos estados para la cabecera: sistema ↔ opuesto del sistema. */
  toggleScheme: () => void
  theme: ThemeId
  setTheme: (t: ThemeId) => void
  dynamic: boolean
  setDynamic: (on: boolean) => void
  effects: boolean
  setEffects: (on: boolean) => void
  visualizer: boolean
  setVisualizer: (on: boolean) => void
  playerSkin: SkinId
  setPlayerSkin: (skin: SkinId) => void
  /** Actualiza el color dinámico a partir de una carátula. */
  setCoverForDynamic: (url: string | null) => void
}

const ThemeContext = createContext<ThemeApi | null>(null)

export function useTheme(): ThemeApi {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>')
  return ctx
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [scheme, setSchemeState] = useState<ColorScheme>(readScheme)
  const [theme, setThemeState] = useState<ThemeId>(() => (safeGet(K_THEME) as ThemeId) || 'red')
  const [dynamic, setDynamicState] = useState(() => safeGet(K_DYNAMIC) === '1')
  const [effects, setEffectsState] = useState(() => safeGet(K_EFFECTS) !== 'off')
  const [visualizer, setVisualizerState] = useState(() => safeGet(K_VISUALIZER) !== 'off')
  const [playerSkin, setPlayerSkinState] = useState<SkinId>(() => resolveSkin(safeGet(K_SKIN)))
  const [sysDark, setSysDark] = useState(systemDark)
  const [cover, setCover] = useState<string | null>(null)

  // El sistema puede cambiar de esquema en cualquier momento (p. ej. según la hora)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSysDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Sincronizar con cambios hechos en otra pestaña
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === K_SCHEME) {
        const s = readScheme()
        applyScheme(s)
        setSchemeState(s)
      } else if (e.key === K_THEME && e.newValue) {
        applyTheme(e.newValue as ThemeId)
        setThemeState(e.newValue as ThemeId)
      } else if (e.key === K_DYNAMIC) {
        applyDynamic(e.newValue === '1')
        setDynamicState(e.newValue === '1')
      } else if (e.key === K_SKIN) {
        setPlayerSkinState(resolveSkin(e.newValue))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setScheme = useCallback((s: ColorScheme) => {
    safeSet(K_SCHEME, s === 'system' ? null : s)
    applyScheme(s)
    setSchemeState(s)
  }, [])

  const resolvedDark = scheme === 'system' ? sysDark : scheme === 'dark'

  const toggleScheme = useCallback(() => {
    // Objetivo = opuesto de lo que se ve. Si coincide con el sistema, se vuelve a "sistema".
    const target: 'light' | 'dark' = resolvedDark ? 'light' : 'dark'
    const sys: 'light' | 'dark' = sysDark ? 'dark' : 'light'
    setScheme(target === sys ? 'system' : target)
  }, [resolvedDark, sysDark, setScheme])

  const setTheme = useCallback((t: ThemeId) => {
    safeSet(K_THEME, t)
    applyTheme(t)
    setThemeState(t)
    if (t === 'amoled' && !resolvedDark) setScheme('dark')
  }, [resolvedDark, setScheme])

  const setDynamic = useCallback((on: boolean) => {
    safeSet(K_DYNAMIC, on ? '1' : null)
    applyDynamic(on)
    setDynamicState(on)
  }, [])

  const setEffects = useCallback((on: boolean) => {
    safeSet(K_EFFECTS, on ? null : 'off')
    applyEffects(on)
    setEffectsState(on)
  }, [])

  const setVisualizer = useCallback((on: boolean) => {
    safeSet(K_VISUALIZER, on ? null : 'off')
    setVisualizerState(on)
  }, [])

  const setPlayerSkin = useCallback((skin: SkinId) => {
    safeSet(K_SKIN, skin)
    setPlayerSkinState(skin)
  }, [])

  // theme-color (barra del navegador / ventana de la app instalada) acorde al fondo actual
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const bg = getComputedStyle(document.body).backgroundColor
      if (!bg) return
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg))
    })
    return () => cancelAnimationFrame(id)
  }, [scheme, sysDark, theme])

  // Color dinámico desde la carátula actual
  useEffect(() => {
    if (!dynamic || !cover) return
    let cancelled = false
    extractAccent(cover).then((hc) => {
      if (cancelled || !hc) return
      const root = document.documentElement
      root.style.setProperty('--dyn-h', String(hc[0]))
      root.style.setProperty('--dyn-c', String(hc[1]))
      safeSet(K_DYN_HC, `${hc[0]},${hc[1]}`)
      const meta = document.querySelectorAll('meta[name="theme-color"]')
      meta.forEach((m) => m.setAttribute('content', `oklch(${resolvedDark ? '20%' : '96%'} 0.03 ${hc[0]})`))
    })
    return () => {
      cancelled = true
    }
  }, [dynamic, cover, resolvedDark])

  const value = useMemo<ThemeApi>(() => ({
    scheme,
    resolvedDark,
    setScheme,
    toggleScheme,
    theme,
    setTheme,
    dynamic,
    setDynamic,
    effects,
    setEffects,
    visualizer,
    setVisualizer,
    playerSkin,
    setPlayerSkin,
    setCoverForDynamic: setCover,
  }), [scheme, resolvedDark, setScheme, toggleScheme, theme, setTheme, dynamic, setDynamic, effects, setEffects, visualizer, setVisualizer, playerSkin, setPlayerSkin])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
