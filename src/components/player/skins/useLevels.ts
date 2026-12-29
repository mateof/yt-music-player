import { useEffect, useRef } from 'react'
import { usePlayer } from '../../../player/PlayerContext'

export const LOW_HIGH = [
  [40, 250],
  [250, 6000],
]
export const LOW_MID_HIGH = [
  [30, 180],
  [180, 2500],
  [2500, 12000],
]

export function useLevels(active: boolean, bands: number[][], inertia: number, onLevels: (levels: number[], now: number) => void) {
  const { watchLevels } = usePlayer()
  const callback = useRef(onLevels)
  useEffect(() => {
    callback.current = onLevels
  })

  useEffect(() => {
    const levels = bands.map(() => 0)
    const still = document.documentElement.dataset.effects === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!active || still) {
      callback.current(levels, performance.now())
      return
    }
    const source = watchLevels()
    let analyser: AnalyserNode | null = null
    let data = new Uint8Array(0)
    let ranges: number[][] = []
    let last = performance.now()
    let raf = requestAnimationFrame(function draw(now) {
      raf = requestAnimationFrame(draw)
      const current = source.analyser()
      if (!current) return
      if (current !== analyser) {
        analyser = current
        data = new Uint8Array(analyser.frequencyBinCount)
        const binWidth = analyser.context.sampleRate / analyser.fftSize
        ranges = bands.map(([low, high]) => {
          const from = Math.min(data.length - 1, Math.round(low / binWidth))
          return [from, Math.max(from + 1, Math.min(data.length, Math.round(high / binWidth)))]
        })
      }
      analyser.getByteFrequencyData(data)
      const ease = 1 - Math.exp(-(now - last) / inertia)
      last = now
      ranges.forEach(([from, to], i) => {
        let sum = 0
        for (let bin = from; bin < to; bin++) sum += data[bin]
        levels[i] += (Math.min(1, (sum / (to - from) / 255) * 1.15) - levels[i]) * ease
      })
      callback.current(levels, now)
    })
    return () => {
      cancelAnimationFrame(raf)
      source.stop()
    }
  }, [active, bands, inertia, watchLevels])
}
