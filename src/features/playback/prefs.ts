import { useEffect, useState } from 'react'

/** Preferencias de reproducción de la v1.3.0 (por dispositivo). */
export interface PlaybackPrefs {
  /** Acelerar los silencios (podcasts) usando el analizador de Web Audio. */
  skipSilence: boolean
  /** Al acabar la cola (sin repetir), seguir con canciones relacionadas, como YouTube Music. */
  autoplay: boolean
}

const KEY = 'yt-music-playback-prefs'
const EVENT = 'playback-prefs-changed'
const DEFAULTS: PlaybackPrefs = { skipSilence: false, autoplay: true }

function load(): PlaybackPrefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<PlaybackPrefs>) }
  } catch {
    return { ...DEFAULTS }
  }
}

let current = load()

export function getPlaybackPrefs(): PlaybackPrefs {
  return current
}

export function updatePlaybackPrefs(changes: Partial<PlaybackPrefs>): void {
  current = { ...current, ...changes }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // ignorar
  }
  window.dispatchEvent(new Event(EVENT))
}

export function usePlaybackPrefs(): [PlaybackPrefs, (c: Partial<PlaybackPrefs>) => void] {
  const [s, setS] = useState(current)
  useEffect(() => {
    const on = () => setS(current)
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) {
        current = load()
        setS(current)
      }
    }
    window.addEventListener(EVENT, on)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(EVENT, on)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return [s, updatePlaybackPrefs]
}
