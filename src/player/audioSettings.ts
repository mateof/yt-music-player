import { useEffect, useState } from 'react'
import i18n from '../i18n'

/** Ajustes de reproducción (persistidos en localStorage y compartidos entre componentes). */

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const

type EqPresetId = 'flat' | 'bass' | 'treble' | 'vocal' | 'rock' | 'pop' | 'electronic' | 'acoustic'

/** Nombre traducido en el idioma activo (getter: se evalúa al pintar). */
function preset(id: EqPresetId, gains: number[]): { readonly name: string; gains: number[] } {
  return { get name() { return i18n.t(`player:eq.presets.${id}`) }, gains }
}

export const EQ_PRESETS: Record<string, { readonly name: string; gains: number[] }> = {
  flat: preset('flat', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  bass: preset('bass', [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]),
  treble: preset('treble', [0, 0, 0, 0, 0, 1, 2, 4, 5, 6]),
  vocal: preset('vocal', [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1]),
  rock: preset('rock', [5, 4, 2, -1, -2, -1, 2, 3, 4, 4]),
  pop: preset('pop', [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2]),
  electronic: preset('electronic', [5, 4, 1, 0, -2, 1, 0, 2, 4, 5]),
  acoustic: preset('acoustic', [3, 3, 2, 1, 1, 1, 2, 2, 2, 1]),
}

export interface AudioSettings {
  /** Enrutar el audio por Web Audio (necesario para normalización, EQ, crossfade suave y visualizador). */
  processing: boolean
  normalize: boolean
  /** Segundos de fundido entre canciones (0 = desactivado). */
  crossfade: number
  /** Precargar la siguiente canción para empalmarla sin hueco. */
  gapless: boolean
  eqEnabled: boolean
  eqPreset: string
  eqGains: number[]
  /** Saltar partes no musicales (SponsorBlock). */
  sponsorBlock: boolean
  /** Sincronizar posiciones, historial y cola con el servidor. */
  syncServer: boolean
}

const KEY = 'yt-music-audio-settings'
const EVENT = 'audio-settings-changed'

/** En iOS el contexto de Web Audio se suspende con la pantalla bloqueada: por defecto desactivado. */
export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  processing: typeof navigator !== 'undefined' ? !isIOS() : true,
  normalize: true,
  crossfade: 0,
  gapless: true,
  eqEnabled: false,
  eqPreset: 'flat',
  eqGains: EQ_PRESETS.flat.gains,
  sponsorBlock: true,
  syncServer: true,
}

let current: AudioSettings = load()

function load(): AudioSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<AudioSettings>
    const merged = { ...DEFAULT_AUDIO_SETTINGS, ...raw }
    if (!Array.isArray(merged.eqGains) || merged.eqGains.length !== EQ_FREQUENCIES.length) merged.eqGains = EQ_PRESETS.flat.gains
    merged.crossfade = Math.max(0, Math.min(12, Number(merged.crossfade) || 0))
    return merged
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS }
  }
}

export function getAudioSettings(): AudioSettings {
  return current
}

export function updateAudioSettings(changes: Partial<AudioSettings>): AudioSettings {
  current = { ...current, ...changes }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // ignorar
  }
  window.dispatchEvent(new Event(EVENT))
  return current
}

export function useAudioSettings(): [AudioSettings, (changes: Partial<AudioSettings>) => void] {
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
  return [s, updateAudioSettings]
}

/** Nivel de referencia de YouTube (LUFS): a este volumen suena todo igual de fuerte. */
export const TARGET_LUFS = -14
/** El loudnessDb de YouTube es la sonoridad absoluta (trackAbsoluteLoudnessLkfs) + 7. */
const LOUDNESS_DB_OFFSET = 7

/**
 * Ganancia lineal para normalizar a partir del loudnessDb de YouTube.
 *
 * Casi toda la música está masterizada entre −6 y −12 LUFS, más fuerte que la referencia:
 * se baja. Solo las grabaciones más flojas que la referencia se suben, como mucho +3 dB y
 * únicamente con el procesado activo (que tiene limitador para que no sature).
 */
export function normalizationGain(loudnessDb: number | null | undefined, canBoost: boolean): number {
  if (loudnessDb === null || loudnessDb === undefined || !isFinite(loudnessDb)) return 1
  const lufs = loudnessDb - LOUDNESS_DB_OFFSET
  const g = 10 ** ((TARGET_LUFS - lufs) / 20)
  return Math.max(0.25, Math.min(canBoost ? 1.41 : 1, g))
}
