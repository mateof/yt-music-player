import { useEffect, useState } from 'react'

/** De dónde sacar las muestras de canciones, en este orden (ver features/preview). */
export type PreviewSource = 'deezer' | 'itunes' | 'youtube'
export const PREVIEW_SOURCES: PreviewSource[] = ['deezer', 'itunes', 'youtube']

/** Preferencias de reproducción de la v1.3.0 (por dispositivo). */
export interface PlaybackPrefs {
  /** Acelerar los silencios (podcasts) usando el analizador de Web Audio. */
  skipSilence: boolean
  /** Al acabar la cola (sin repetir), seguir con canciones relacionadas, como YouTube Music. */
  autoplay: boolean
  /** Fuentes de las muestras: la primera que tenga la canción. Si ninguna, «no hay muestra». */
  previewSources: PreviewSource[]
}

const KEY = 'yt-music-playback-prefs'
const EVENT = 'playback-prefs-changed'
const DEFAULTS: PlaybackPrefs = { skipSilence: false, autoplay: true, previewSources: PREVIEW_SOURCES }

function load(): PlaybackPrefs {
  try {
    const saved = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<PlaybackPrefs>) }
    const sources = Array.isArray(saved.previewSources) ? PREVIEW_SOURCES.filter((x) => saved.previewSources.includes(x)) : []
    return { ...saved, previewSources: sources.length ? sources : PREVIEW_SOURCES }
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
