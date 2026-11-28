import { Song, deleteServerPosition, getServerPositions, putServerPosition } from '../services/api'
import { getAudioSettings } from './audioSettings'

/**
 * Guarda/reanuda la posición de episodios largos (podcasts, >10 min).
 * localStorage es la fuente inmediata (y offline); el servidor sincroniza entre
 * dispositivos (PUT como mucho cada ~15 s por episodio y al pausar).
 */

const KEY = 'yt-music-positions'
const MIN_LONG_FORM_SECONDS = 600
const MAX_ENTRIES = 300
const SERVER_THROTTLE_MS = 15_000

type Positions = Record<string, { t: number; d: number; at: number }>

const lastServerPut = new Map<string, number>()

function read(): Positions {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Positions
  } catch {
    return {}
  }
}

function write(p: Positions): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // ignorar
  }
  window.dispatchEvent(new Event('positions-changed'))
}

export function isLongForm(song: Song, duration?: number): boolean {
  if (song.type === 'episode') return true
  if (song.durationSeconds && song.durationSeconds > MIN_LONG_FORM_SECONDS) return true
  return !!duration && isFinite(duration) && duration > MIN_LONG_FORM_SECONDS
}

export function getSavedPosition(videoId: string): number | null {
  const entry = read()[videoId]
  return entry && entry.t > 5 ? entry.t : null
}

/** Fracción escuchada (0..1) o null si no hay posición guardada. */
export function getProgress(videoId: string): number | null {
  const entry = read()[videoId]
  if (!entry || !entry.d) return null
  return Math.min(1, entry.t / entry.d)
}

export function savePosition(videoId: string, t: number, d: number, force = false): void {
  if (!isFinite(t) || t < 5) return
  const p = read()
  const finished = isFinite(d) && d > 0 && t > d - 15
  if (finished) {
    delete p[videoId]
  } else {
    p[videoId] = { t, d: isFinite(d) ? d : 0, at: Date.now() }
  }
  const keys = Object.keys(p)
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => p[a].at - p[b].at).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete p[k])
  }
  write(p)

  if (!getAudioSettings().syncServer) return
  const now = Date.now()
  if (!force && now - (lastServerPut.get(videoId) ?? 0) < SERVER_THROTTLE_MS) return
  lastServerPut.set(videoId, now)
  if (finished) deleteServerPosition(videoId)
  else putServerPosition(videoId, Math.round(t), isFinite(d) ? Math.round(d) : 0)
}

export function clearPosition(videoId: string): void {
  const p = read()
  if (p[videoId]) {
    delete p[videoId]
    write(p)
  }
  if (getAudioSettings().syncServer) deleteServerPosition(videoId)
}

/** Trae las posiciones del servidor y conserva la más reciente de cada episodio. */
export async function syncPositionsFromServer(): Promise<void> {
  if (!getAudioSettings().syncServer) return
  try {
    const remote = await getServerPositions()
    const local = read()
    let changed = false
    for (const [id, r] of Object.entries(remote)) {
      const at = new Date(r.updated_at).getTime() || 0
      const l = local[id]
      if (!l || at > l.at) {
        local[id] = { t: r.position, d: r.duration, at }
        changed = true
      }
    }
    if (changed) write(local)
  } catch {
    // Backend sin soporte o sin conexión: seguir con lo local
  }
}
