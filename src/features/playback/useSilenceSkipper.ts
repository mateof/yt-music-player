import { useEffect, useRef, useState } from 'react'
import type { AudioEngine } from '../../player/audioEngine'

/**
 * "Saltar silencios": mide el nivel (RMS) con el AnalyserNode del grafo Web Audio y, cuando hay
 * silencio durante más de SILENCE_MS, acelera temporalmente la reproducción hasta que vuelve el sonido.
 * Necesita el grafo de procesado (en iOS está desactivado por defecto).
 */

const TICK_MS = 100
const SILENCE_MS = 600
/** RMS (0..1) por debajo del cual se considera silencio, normalizado por el volumen. ≈ −42 dBFS */
const THRESHOLD = 0.008
const SILENCE_RATE = 3

/** Devuelve los segundos ahorrados en esta sesión. */
export function useSilenceSkipper(engine: AudioEngine, enabled: boolean, playing: boolean, volume: number, muted: boolean): number {
  const [saved, setSaved] = useState(0)
  const savedRef = useRef(0)

  useEffect(() => {
    if (!enabled || !playing || muted || volume < 0.05) {
      engine.setSilenceRate(null)
      return
    }
    engine.ensureGraph()
    let quietSince: number | null = null
    let boosted = false
    let last = performance.now()
    let buf: Float32Array<ArrayBuffer> | null = null
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now
      const an = engine.analyser
      if (!an) return
      if (!buf || buf.length !== an.fftSize) buf = new Float32Array(an.fftSize)
      an.getFloatTimeDomainData(buf)
      let sum = 0
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
      // El analizador va después del volumen maestro: normalizar para no confundir volumen bajo con silencio
      const rms = Math.sqrt(sum / buf.length) / Math.max(volume, 0.05)
      if (boosted) {
        // A mayor velocidad se escucha más contenido por segundo real
        savedRef.current += dt * (engine.effectiveRate / engine.playbackRate - 1)
      }
      if (rms < THRESHOLD) {
        quietSince ??= now
        if (!boosted && now - quietSince >= SILENCE_MS) {
          boosted = true
          engine.setSilenceRate(SILENCE_RATE)
        }
      } else {
        quietSince = null
        if (boosted) {
          boosted = false
          engine.setSilenceRate(null)
          setSaved(savedRef.current)
        }
      }
    }, TICK_MS)
    return () => {
      window.clearInterval(id)
      engine.setSilenceRate(null)
      setSaved(savedRef.current)
    }
  }, [engine, enabled, playing, volume, muted])

  return saved
}
