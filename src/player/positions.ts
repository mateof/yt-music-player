import { Song } from '../services/api'

/** Guarda/reanuda la posición de episodios largos (podcasts, >10 min). */

const KEY = 'yt-music-positions'
const MIN_LONG_FORM_SECONDS = 600
const MAX_ENTRIES = 200

type Positions = Record<string, { t: number; d: number; at: number }>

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

export function savePosition(videoId: string, t: number, d: number): void {
  if (!isFinite(t) || t < 5) return
  const p = read()
  if (isFinite(d) && d > 0 && t > d - 15) {
    // Prácticamente terminado: olvidar
    delete p[videoId]
  } else {
    p[videoId] = { t, d: isFinite(d) ? d : 0, at: Date.now() }
  }
  const keys = Object.keys(p)
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => p[a].at - p[b].at).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete p[k])
  }
  write(p)
}

export function clearPosition(videoId: string): void {
  const p = read()
  if (p[videoId]) {
    delete p[videoId]
    write(p)
  }
}
