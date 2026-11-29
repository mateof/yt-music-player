import { useSyncExternalStore } from 'react'
import { LocalTrack, Song, deleteServerPosition, getServerPositions, putServerPosition } from '../services/api'
import { getAudioSettings } from './audioSettings'

/**
 * Guarda/reanuda la posición de lo largo (episodios, vídeos y archivos de más de 10 min) y
 * recuerda lo que ya se ha escuchado entero.
 * localStorage es la fuente inmediata (y offline); el servidor sincroniza entre
 * dispositivos (PUT como mucho cada ~15 s y al pausar). Lo escuchado se guarda en el
 * servidor con la posición igual a la duración, así funciona con servidores anteriores.
 */

const KEY = 'yt-music-positions'
const MIN_LONG_FORM_SECONDS = 600
const MAX_ENTRIES = 2000
const SERVER_THROTTLE_MS = 15_000
/** Si quedan menos de estos segundos, cuenta como escuchado. */
const FINISHED_MARGIN = 15

/** t: segundo, d: duración, at: cuándo, f: escuchado entero */
type Positions = Record<string, { t: number; d: number; at: number; f?: 1 }>

const lastServerPut = new Map<string, number>()
let cached: Positions | null = null
let version = 0

function read(): Positions {
  if (cached) return cached
  try {
    cached = JSON.parse(localStorage.getItem(KEY) || '{}') as Positions
  } catch {
    cached = {}
  }
  return cached
}

function write(p: Positions): void {
  const keys = Object.keys(p)
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => p[a].at - p[b].at).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete p[k])
  }
  cached = p
  version++
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // ignorar
  }
  window.dispatchEvent(new Event('positions-changed'))
}

// Otra pestaña ha cambiado las posiciones
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    cached = null
    version++
    window.dispatchEvent(new Event('positions-changed'))
  })
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('positions-changed', cb)
  return () => window.removeEventListener('positions-changed', cb)
}

/** Vuelve a pintar el componente cuando cambia alguna posición o marca de escuchado. */
export function usePositions(): number {
  return useSyncExternalStore(subscribe, () => version)
}

function isFinished(t: number, d: number): boolean {
  return isFinite(d) && d > 0 && t >= d - FINISHED_MARGIN
}

export function isLongForm(song: Song, duration?: number): boolean {
  if (song.type === 'episode') return true
  if (song.durationSeconds && song.durationSeconds > MIN_LONG_FORM_SECONDS) return true
  return !!duration && isFinite(duration) && duration > MIN_LONG_FORM_SECONDS
}

export function isLongTrack(track: LocalTrack, duration?: number): boolean {
  if (track.durationSeconds && track.durationSeconds > MIN_LONG_FORM_SECONDS) return true
  return !!duration && isFinite(duration) && duration > MIN_LONG_FORM_SECONDS
}

/** Hash corto y estable (FNV-1a de 32 bits en base 36). */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** Clave de un archivo del servidor: su videoId si se conoce; si no, carpeta + nombre. */
export function localTrackKey(playlist: string, track: LocalTrack): string {
  return track.videoId || `local-${hash(`${playlist}/${track.filename}`)}-${hash(track.filename)}`
}

export function getSavedPosition(key: string): number | null {
  const entry = read()[key]
  return entry && !entry.f && entry.t > 5 ? entry.t : null
}

/** Fracción escuchada (0..1; 1 si se escuchó entero) o null si no hay nada guardado. */
export function getProgress(key: string): number | null {
  const entry = read()[key]
  if (!entry) return null
  if (entry.f) return 1
  if (!entry.d) return null
  return Math.min(1, entry.t / entry.d)
}

export function isPlayed(key: string): boolean {
  return !!read()[key]?.f
}

function sync(key: string, t: number, d: number, force: boolean): void {
  if (!getAudioSettings().syncServer) return
  const now = Date.now()
  if (!force && now - (lastServerPut.get(key) ?? 0) < SERVER_THROTTLE_MS) return
  lastServerPut.set(key, now)
  putServerPosition(key, Math.round(t), isFinite(d) ? Math.round(d) : 0)
}

export function savePosition(key: string, t: number, d: number, force = false): void {
  if (!isFinite(t) || t < 5) return
  if (isFinished(t, d)) {
    markPlayed(key, d)
    return
  }
  const p = { ...read() }
  p[key] = { t, d: isFinite(d) ? d : 0, at: Date.now() }
  write(p)
  sync(key, t, d, force)
}

/** Marca como escuchado entero (al terminar o desde el menú). */
export function markPlayed(key: string, duration?: number | null): void {
  const p = { ...read() }
  const prev = p[key]
  if (prev?.f) return
  const d = duration && isFinite(duration) && duration > 0 ? duration : prev?.d || 1
  p[key] = { t: d, d, at: Date.now(), f: 1 }
  write(p)
  sync(key, d, d, true)
}

/** Olvida la posición y la marca de escuchado (vuelve a empezar desde el principio). */
export function clearPosition(key: string): void {
  const p = read()
  if (p[key]) {
    const next = { ...p }
    delete next[key]
    write(next)
  }
  if (getAudioSettings().syncServer) deleteServerPosition(key)
}

/** Trae las posiciones del servidor y conserva la más reciente de cada episodio. */
export async function syncPositionsFromServer(): Promise<void> {
  if (!getAudioSettings().syncServer) return
  try {
    const remote = await getServerPositions()
    const local = { ...read() }
    let changed = false
    for (const [id, r] of Object.entries(remote)) {
      const at = new Date(r.updated_at).getTime() || 0
      const l = local[id]
      if (!l || at > l.at) {
        local[id] = isFinished(r.position, r.duration)
          ? { t: r.duration, d: r.duration, at, f: 1 }
          : { t: r.position, d: r.duration, at }
        changed = true
      }
    }
    if (changed) write(local)
  } catch {
    // Backend sin soporte o sin conexión: seguir con lo local
  }
}
