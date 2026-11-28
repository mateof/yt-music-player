import { useEffect, useRef } from 'react'

/** Color del acento ya resuelto (light-dark(), tema y color dinámico) a partir del estilo calculado. */
let probe: HTMLSpanElement | null = null
let cached = { at: 0, value: '#e44' }
function resolveAccent(near: Element): string {
  const now = performance.now()
  if (now - cached.at < 500) return cached.value
  if (!probe) {
    probe = document.createElement('span')
    probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;color:var(--c-accent)'
    probe.setAttribute('aria-hidden', 'true')
  }
  if (probe.parentElement !== near.parentElement) near.parentElement?.appendChild(probe)
  cached = { at: now, value: getComputedStyle(probe).color || '#e44' }
  return cached.value
}

/**
 * Visualizador de audio (barras) a partir del AnalyserNode del motor.
 * Se detiene cuando la pestaña está oculta o la reproducción en pausa para ahorrar batería,
 * y no se dibuja con prefers-reduced-motion (es decorativo).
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
    let data: Uint8Array<ArrayBuffer> | null = null
    const bars = 48

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round(r.height * dpr))
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = () => {
      raf = 0
      if (document.hidden || !playing) return
      const analyser = getAnalyser()
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = resolveAccent(canvas)
      if (analyser) {
        if (!data || data.length !== analyser.frequencyBinCount) data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
        analyser.getByteFrequencyData(data)
      }
      const gap = w / bars * 0.28
      const bw = w / bars - gap
      for (let i = 0; i < bars; i++) {
        // Escala logarítmica: más resolución en graves
        const idx = data ? Math.min(data.length - 1, Math.floor((Math.pow(i / bars, 1.6)) * data.length * 0.85)) : 0
        const v = data ? data[idx] / 255 : 0.12 + 0.08 * Math.sin(performance.now() / 400 + i / 3)
        const bh = Math.max(h * 0.04, v * h * 0.95)
        const x = i * (bw + gap) + gap / 2
        ctx.globalAlpha = 0.35 + v * 0.65
        const r = Math.min(bw / 2, 6)
        ctx.beginPath()
        ctx.roundRect(x, h - bh, bw, bh, [r, r, 2, 2])
        ctx.fill()
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
    }

    const start = () => {
      if (!raf && !document.hidden && playing) raf = requestAnimationFrame(draw)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', start)
    }
  }, [getAnalyser, playing])

  return <canvas ref={canvasRef} className={`w-full h-full ${className}`} aria-hidden />
}
