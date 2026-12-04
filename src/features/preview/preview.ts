import { useSyncExternalStore } from 'react'

/**
 * Muestras cortas de canciones (20–30 s) para decidir sin abrir la canción entera.
 *
 * El servidor da la de Deezer si tiene la misma canción (instantánea) o recorta 20 s del audio de
 * YouTube (unos 160 KB). Un solo <audio> para toda la app: empezar una muestra para la anterior.
 * No depende del reproductor (la pantalla de invitado de la fiesta no lo tiene); en la app, la barra
 * de muestra pausa el reproductor mientras suena (PreviewBar).
 */
export interface PreviewMeta {
  videoId: string
  title: string
  artist: string
}

export interface PreviewState extends PreviewMeta {
  status: 'loading' | 'playing' | 'error'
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
  a.addEventListener('error', () => { if (state && a.getAttribute('src')) set({ ...state, status: 'error' }) })
  audio = a
  return a
}

/** Empieza la muestra de `meta` (o la para, si es la que ya suena). */
export function togglePreview(meta: PreviewMeta, src: string): void {
  if (state?.videoId === meta.videoId && state.status !== 'error') return stopPreview()
  const a = element()
  set({ ...meta, status: 'loading', progress: 0 })
  a.src = src
  a.play().catch((e: unknown) => {
    // Otra muestra la ha sustituido (AbortError): no es un fallo
    if (state?.videoId === meta.videoId && !(e instanceof DOMException && e.name === 'AbortError')) set({ ...state, status: 'error' })
  })
}

/** Empieza la muestra de `meta` (si ya suena, la deja seguir). */
export function startPreview(meta: PreviewMeta, src: string): void {
  if (state?.videoId === meta.videoId && state.status !== 'error') return
  togglePreview(meta, src)
}

export function stopPreview(): void {
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  if (state) set(null)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function usePreview(): PreviewState | null {
  return useSyncExternalStore(subscribe, () => state)
}

/** Parámetros para que el servidor busque la misma canción en Deezer. */
export function previewQuery(song: { title?: string | null; artist?: string | null; durationSeconds?: number | null }): string {
  const p = new URLSearchParams()
  if (song.title) p.set('title', song.title)
  if (song.artist) p.set('artist', song.artist)
  if (song.durationSeconds) p.set('duration', String(Math.round(song.durationSeconds)))
  return p.toString()
}
