import type { QueueItem } from '../../player/queue'
import { isLongForm } from '../../player/positions'

/**
 * Velocidad de reproducción recordada por podcast (o por episodio/pista larga si no tiene podcast).
 * La música va siempre a 1× salvo que el usuario la cambie en esa canción (no se guarda).
 */

const KEY = 'yt-music-playback-rates'
const MAX_ENTRIES = 300
export const RATE_OPTIONS = [0.5, 0.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const
export const MIN_RATE = 0.5
export const MAX_RATE = 3

type Rates = Record<string, { r: number; at: number }>

function read(): Rates {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}') as Rates
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

function write(r: Rates): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(r))
  } catch {
    // ignorar
  }
}

export function clampRate(r: number): number {
  return Math.round(Math.max(MIN_RATE, Math.min(MAX_RATE, r || 1)) * 100) / 100
}

/** Clave de la velocidad recordada o null si el elemento no es de formato largo (música). */
export function rateKey(item: QueueItem | null): string | null {
  if (!item) return null
  if (item.kind === 'remote') {
    if (item.song.podcastId) return `p:${item.song.podcastId}`
    return isLongForm(item.song) ? `v:${item.song.videoId}` : null
  }
  return (item.track.durationSeconds ?? 0) > 600 ? `l:${item.playlist}` : null
}

export function getRememberedRate(item: QueueItem | null): number {
  const k = rateKey(item)
  if (!k) return 1
  return clampRate(read()[k]?.r ?? 1)
}

export function rememberRate(item: QueueItem | null, rate: number): void {
  const k = rateKey(item)
  if (!k) return
  const all = read()
  if (rate === 1) delete all[k]
  else all[k] = { r: clampRate(rate), at: Date.now() }
  const entries = Object.entries(all)
  if (entries.length > MAX_ENTRIES) {
    entries.sort((a, b) => b[1].at - a[1].at)
    write(Object.fromEntries(entries.slice(0, MAX_ENTRIES)))
    return
  }
  write(all)
}
