import { useEffect, useRef } from 'react'

/** Color del acento ya resuelto (light-dark(), tema y color dinámico) a partir del estilo calculado. */
let probe: HTMLSpanElement | null = null
let cached = { at: 0, value: '#e44' }
function resolveAccent(near: Element): string {
  const now = performance.now()
  if (now - cached.at < 1000) return cached.value
  if (!probe) {
    probe = document.createElement('span')
    probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;color:var(--c-accent)'
    probe.setAttribute('aria-hidden', 'true')
  }
  if (probe.parentElement !== near.parentElement) near.parentElement?.appendChild(probe)
  cached = { at: now, value: getComputedStyle(probe).color || '#e44' }
  return cached.value
}

const BARS = 48
const BARS_LITE = 28
/** Fotogramas por segundo: con 30 se ve igual de fluido y gasta la mitad. */
const FPS = 30
const FPS_LITE = 20
/** Niveles de opacidad: una pasada de pintado por nivel, no una por barra. */
const LEVELS = 4

/**
 * Visualizador de audio (barras) a partir del AnalyserNode del motor.
 * Para no cargar el dispositivo:
 * - solo dibuja si se ve (pestaña visible, en pantalla y con tamaño) y está sonando;
 * - 30 fps como mucho y, si el dispositivo no llega, pasa solo a un modo ligero
 *   (menos barras, 20 fps, sin alta densidad de píxeles);
 * - agrupa las barras por opacidad (4 pintados por fotograma en vez de 48);
 * - si no hay datos de audio o hay silencio, se queda quieto en vez de animarse.
 * No se dibuja con prefers-reduced-motion (es decorativo).
 */
export function Visualizer({ getAnalyser, playing, className = '' }: { getAnalyser: () => AnalyserNode | null; playing: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let onScreen = true
    let lite = false
    let data: Uint8Array<ArrayBuffer> | null = null
    let bins: number[] = []
    let last = 0
    let slowFrames = 0
    let idle = false
    const levels: number[][] = Array.from({ length: LEVELS }, () => [])

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = lite ? 1 : Math.min(1.5, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round(r.height * dpr))
      idle = false
    }
    resize()
    const ro = new ResizeObserver(() => {
      resize()
      start()
    })
    ro.observe(canvas)

    const bars = () => (lite ? BARS_LITE : BARS)
    // Escala logarítmica (más resolución en graves), calculada una vez por tamaño de datos
    const mapBins = (len: number) => {
      const n = bars()
      bins = Array.from({ length: n }, (_, i) => Math.min(len - 1, Math.floor(Math.pow(i / n, 1.6) * len * 0.85)))
    }

    const paint = (values: number[] | null) => {
      const w = canvas.width
      const h = canvas.height
      const n = bars()
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = resolveAccent(canvas)
      const slot = w / n
      const gap = slot * 0.28
      const bw = slot - gap
      const r = Math.min(bw / 2, 6)
      for (const l of levels) l.length = 0
      for (let i = 0; i < n; i++) {
        const v = values ? values[i] : 0
        levels[Math.min(LEVELS - 1, Math.floor(v * LEVELS))].push(i, v)
      }
      for (let l = 0; l < LEVELS; l++) {
        const list = levels[l]
        if (!list.length) continue
        ctx.globalAlpha = 0.35 + ((l + 0.5) / LEVELS) * 0.65
        ctx.beginPath()
        for (let k = 0; k < list.length; k += 2) {
          const bh = Math.max(h * 0.04, list[k + 1] * h * 0.95)
          ctx.roundRect(list[k] * slot + gap / 2, h - bh, bw, bh, [r, r, 2, 2])
        }
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    const values: number[] = []
    const frame = (now: number) => {
      raf = 0
      if (!running()) return
      raf = requestAnimationFrame(frame)
      const interval = 1000 / (lite ? FPS_LITE : FPS)
      const elapsed = now - last
      if (elapsed < interval - 2) return
      // Si los fotogramas llegan muy tarde, el dispositivo va justo: modo ligero
      if (last && !lite) {
        slowFrames = elapsed > interval * 2 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
        if (slowFrames > 20) {
          lite = true
          resize()
          bins = []
        }
      }
      // Sin acumular retraso: el siguiente toca en el múltiplo del intervalo, no a partir de ahora
      last = elapsed < interval * 3 ? now - (elapsed % interval) : now
      const analyser = getAnalyser()
      if (!analyser) {
        if (!idle) paint(null)
        idle = true
        return
      }
      if (!data || data.length !== analyser.frequencyBinCount) {
        data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
        bins = []
      }
      if (bins.length !== bars()) mapBins(data.length)
      analyser.getByteFrequencyData(data)
      let sum = 0
      values.length = bins.length
      for (let i = 0; i < bins.length; i++) {
        values[i] = data[bins[i]] / 255
        sum += values[i]
      }
      // Silencio: un pintado y quieto hasta que vuelva el sonido
      if (sum === 0) {
        if (!idle) paint(null)
        idle = true
        return
      }
      idle = false
      paint(values)
    }

    const running = () => playing && onScreen && !document.hidden && canvas.width > 1
    const start = () => {
      if (!raf && running()) {
        last = 0
        raf = requestAnimationFrame(frame)
      }
    }
    // En pantalla y visible (en móvil está oculto con CSS: así no gasta nada)
    const io = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting
      start()
    })
    io.observe(canvas)
    if (!playing) paint(null)
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', start)
    }
  }, [getAnalyser, playing])

  return <canvas ref={canvasRef} className={`w-full h-full ${className}`} aria-hidden />
}
