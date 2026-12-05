import { useSyncExternalStore } from 'react'
import { getPlaybackPrefs } from '../playback/prefs'

/**
 * Muestras cortas de canciones (20–30 s) para decidir sin abrir la canción entera.
 *
 * El servidor da la de la primera fuente elegida en Ajustes que tenga la misma canción: Deezer o
 * Apple iTunes (instantáneas) o un recorte de 20 s del audio de YouTube (unos 160 KB). Un solo <audio> para toda la app: empezar una muestra para la anterior.
 * No depende del reproductor (la pantalla de invitado de la fiesta no lo tiene); en la app, la barra
 * de muestra pausa el reproductor mientras suena (PreviewBar).
 */
export interface PreviewMeta {
  videoId: string
  title: string
  artist: string
}

export interface PreviewState extends PreviewMeta {
  /** notfound: ninguna de las fuentes elegidas tiene muestra de esta canción */
  status: 'loading' | 'playing' | 'error' | 'notfound'
  progress: number // 0–1
}

let state: PreviewState | null = null
let audio: HTMLAudioElement | null = null
const listeners = new Set<() => void>()

function set(next: PreviewState | null) {
  state = next
  listeners.forEach((l) => l())
}

function element(): HTMLAudioElement {
  if (audio) return audio
  const a = new Audio()
  a.preload = 'auto'
  a.addEventListener('playing', () => { if (state) set({ ...state, status: 'playing' }) })
  a.addEventListener('timeupdate', () => {
    if (state && a.duration) set({ ...state, progress: Math.min(1, a.currentTime / a.duration) })
  })
  a.addEventListener('ended', () => stopPreview())
  a.addEventListener('error', () => { if (state && a.getAttribute('src')) void failed(state.videoId, a.src) })
  audio = a
  return a
}

/**
 * No se pudo cargar: ¿fallo o es que no hay muestra (404)? Solo se pregunta si YouTube no está entre
 * las fuentes (con YouTube siempre la hay): el servidor recuerda lo que no encontró y contesta al momento.
 */
async function failed(videoId: string, src: string) {
  let status: PreviewState['status'] = 'error'
  try {
    if (!new URL(src).searchParams.get('sources')?.includes('youtube')) {
      const r = await fetch(src)
      if (r.status === 404) status = 'notfound'
      void r.body?.cancel()
    }
  } catch { /* sin conexión: error */ }
  if (state?.videoId === videoId) set({ ...state, status })
}

/** Empieza la muestra de `meta` (o la para, si es la que ya suena). */
export function togglePreview(meta: PreviewMeta, src: string): void {
  if (state?.videoId === meta.videoId && !failedStatus(state)) return stopPreview()
  const a = element()
  set({ ...meta, status: 'loading', progress: 0 })
  a.src = src
  a.play().catch((e: unknown) => {
    // Otra muestra la ha sustituido (AbortError): no es un fallo. Si el audio no carga, lo decide
    // el evento `error` (puede ser que no haya muestra, no un fallo)
    if (state?.videoId === meta.videoId && !a.error && !(e instanceof DOMException && e.name === 'AbortError')) set({ ...state, status: 'error' })
  })
}

/** Empieza la muestra de `meta` (si ya suena, la deja seguir). */
export function startPreview(meta: PreviewMeta, src: string): void {
  if (state?.videoId === meta.videoId && !failedStatus(state)) return
  togglePreview(meta, src)
}

export function failedStatus(s: Pick<PreviewState, 'status'> | null | undefined): boolean {
  return s?.status === 'error' || s?.status === 'notfound'
}

export function stopPreview(): void {
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  if (state) set(null)
}

/** Al soltar la pulsación larga: para la muestra, pero el aviso de fallo / «no hay muestra» se deja ver un poco. */
export function releasePreview(): void {
  if (!failedStatus(state)) return stopPreview()
  const shown = state
  window.setTimeout(() => { if (state === shown) stopPreview() }, 2500)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function usePreview(): PreviewState | null {
  return useSyncExternalStore(subscribe, () => state)
}

/** Parámetros para que el servidor busque la misma canción en Deezer/iTunes, y de dónde sacarla. */
export function previewQuery(song: { title?: string | null; artist?: string | null; durationSeconds?: number | null }): string {
  const p = new URLSearchParams()
  if (song.title) p.set('title', song.title)
  if (song.artist) p.set('artist', song.artist)
  if (song.durationSeconds) p.set('duration', String(Math.round(song.durationSeconds)))
  p.set('sources', getPlaybackPrefs().previewSources.join(','))
  return p.toString()
}
