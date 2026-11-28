import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { intlLocale } from '../../i18n'

/**
 * Traducción de letras en el dispositivo con las APIs integradas del navegador
 * (Translator y LanguageDetector, Chrome 138+). Nada sale del dispositivo.
 * Crear un traductor o detector cuyo modelo haya que descargar exige activación del usuario,
 * así que todo se inicia desde el botón "Traducir".
 */

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

interface CreateMonitor {
  addEventListener: (type: 'downloadprogress', cb: (e: Event & { loaded: number }) => void) => void
}

interface TranslatorInstance {
  translate: (text: string, opts?: { signal?: AbortSignal }) => Promise<string>
  destroy?: () => void
}
interface TranslatorStatic {
  availability: (opts: { sourceLanguage: string; targetLanguage: string }) => Promise<Availability>
  create: (opts: { sourceLanguage: string; targetLanguage: string; signal?: AbortSignal; monitor?: (m: CreateMonitor) => void }) => Promise<TranslatorInstance>
}
interface DetectorInstance {
  detect: (text: string, opts?: { signal?: AbortSignal }) => Promise<Array<{ detectedLanguage: string; confidence: number }>>
  destroy?: () => void
}
interface DetectorStatic {
  availability: (opts?: { expectedInputLanguages?: string[] }) => Promise<Availability>
  create: (opts?: { signal?: AbortSignal; monitor?: (m: CreateMonitor) => void }) => Promise<DetectorInstance>
}

function apis(): { Translator?: TranslatorStatic; LanguageDetector?: DetectorStatic } {
  return self as unknown as { Translator?: TranslatorStatic; LanguageDetector?: DetectorStatic }
}

export function isTranslationSupported(): boolean {
  return typeof self !== 'undefined' && 'Translator' in self && 'LanguageDetector' in self
}

export function languageName(code: string, inLocale = intlLocale()): string {
  try {
    return new Intl.DisplayNames([inLocale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

export type TranslationStatus =
  | { kind: 'idle' }
  | { kind: 'detecting' }
  | { kind: 'downloading'; progress: number }
  | { kind: 'translating'; done: number; total: number }
  | { kind: 'done'; source: string }
  | { kind: 'same'; language: string }
  | { kind: 'unavailable'; source: string; target: string }
  | { kind: 'error'; reason: 'undetected' | 'gesture' | 'failed' }

/** Caché en memoria: videoId|idioma destino → traducción por línea. */
const cache = new Map<string, { source: string; lines: string[] }>()
let detector: DetectorInstance | null = null
const translators = new Map<string, TranslatorInstance>()

async function getDetector(onProgress: (p: number) => void, signal: AbortSignal): Promise<DetectorInstance> {
  if (detector) return detector
  const LD = apis().LanguageDetector!
  detector = await LD.create({ signal, monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(e.loaded)) })
  return detector
}

async function getTranslator(source: string, target: string, onProgress: (p: number) => void, signal: AbortSignal): Promise<TranslatorInstance | null> {
  const key = `${source}>${target}`
  const existing = translators.get(key)
  if (existing) return existing
  const T = apis().Translator!
  const avail = await T.availability({ sourceLanguage: source, targetLanguage: target })
  if (avail === 'unavailable') return null
  const tr = await T.create({ sourceLanguage: source, targetLanguage: target, signal, monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(e.loaded)) })
  translators.set(key, tr)
  return tr
}

/**
 * Traduce las líneas de una letra al idioma de la interfaz.
 * `translations[i]` es la traducción de `lines[i]` (o undefined mientras no esté).
 */
export function useLyricsTranslation(videoId: string, lines: string[]) {
  const { i18n } = useTranslation()
  const target = i18n.language.split('-')[0]
  const cacheKey = `${videoId}|${target}`
  const [status, setStatus] = useState<TranslationStatus>(() => {
    const c = cache.get(cacheKey)
    return c ? { kind: 'done', source: c.source } : { kind: 'idle' }
  })
  const [translations, setTranslations] = useState<string[] | null>(() => cache.get(cacheKey)?.lines ?? null)
  const [visible, setVisible] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const linesRef = useRef(lines)
  linesRef.current = lines

  // Cambio de canción o de idioma: reiniciar (manteniendo lo que ya esté en caché)
  useEffect(() => {
    abortRef.current?.abort()
    const c = cache.get(cacheKey)
    setTranslations(c?.lines ?? null)
    setStatus(c ? { kind: 'done', source: c.source } : { kind: 'idle' })
    if (!c) setVisible(false)
  }, [cacheKey])

  useEffect(() => () => abortRef.current?.abort(), [])

  const start = useCallback(async () => {
    const cached = cache.get(cacheKey)
    if (cached) {
      setTranslations(cached.lines)
      setStatus({ kind: 'done', source: cached.source })
      setVisible(true)
      return
    }
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    const src = linesRef.current
    const text = src.filter((l) => l.trim()).join('\n')
    if (!text) return
    setVisible(true)
    try {
      setStatus({ kind: 'detecting' })
      const det = await getDetector((p) => setStatus({ kind: 'downloading', progress: p }), ac.signal)
      const results = await det.detect(text.slice(0, 4000), { signal: ac.signal })
      const best = results.find((r) => r.detectedLanguage !== 'und')
      if (!best || best.confidence < 0.3) {
        setStatus({ kind: 'error', reason: 'undetected' })
        return
      }
      const source = best.detectedLanguage.split('-')[0]
      if (source === target) {
        setStatus({ kind: 'same', language: source })
        return
      }
      const tr = await getTranslator(source, target, (p) => setStatus({ kind: 'downloading', progress: p }), ac.signal)
      if (!tr) {
        setStatus({ kind: 'unavailable', source, target })
        return
      }
      // Traducir línea a línea (sin repetir estribillos) para conservar la sincronización
      const unique = [...new Set(src.map((l) => l.trim()).filter(Boolean))]
      const map = new Map<string, string>()
      setStatus({ kind: 'translating', done: 0, total: unique.length })
      for (let i = 0; i < unique.length; i++) {
        if (ac.signal.aborted) return
        map.set(unique[i], await tr.translate(unique[i], { signal: ac.signal }))
        if (i % 4 === 3 || i === unique.length - 1) {
          setStatus({ kind: 'translating', done: i + 1, total: unique.length })
          setTranslations(src.map((l) => map.get(l.trim()) ?? ''))
        }
      }
      const out = src.map((l) => map.get(l.trim()) ?? '')
      cache.set(cacheKey, { source, lines: out })
      setTranslations(out)
      setStatus({ kind: 'done', source })
    } catch (e) {
      if (ac.signal.aborted) return
      const name = e instanceof DOMException ? e.name : ''
      // Sin activación de usuario (el modelo necesita descargarse): pedir otro clic
      setStatus({ kind: 'error', reason: name === 'NotAllowedError' ? 'gesture' : 'failed' })
    }
  }, [cacheKey, target])

  const hide = useCallback(() => {
    abortRef.current?.abort()
    setVisible(false)
    setStatus((s) => (s.kind === 'done' ? s : { kind: 'idle' }))
  }, [])

  return { status, translations: visible ? translations : null, visible, start, hide, target }
}
