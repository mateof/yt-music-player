import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Minimize2, MicVocal, Pause, Play } from 'lucide-react'
import { LyricsLine, formatTime, getLyrics } from '../../services/api'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import * as Q from '../../player/queue'
import { Spinner } from '../../ui/primitives'

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Fin de una línea: su end_ms o, si no viene, el inicio de la siguiente. */
function lineEnd(lines: LyricsLine[], i: number): number {
  const l = lines[i]
  if (l.end_ms > l.start_ms) return l.end_ms
  return lines[i + 1]?.start_ms ?? l.start_ms + 4000
}

/**
 * Modo karaoke: letra sincronizada a pantalla completa con la línea actual rellenándose
 * progresivamente. Opcionalmente reduce la voz (cancelación del canal central con Web Audio).
 */
export function Karaoke({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const { t } = useTranslation('lyrics')
  const p = usePlayer()
  const ref = useRef<HTMLDialogElement>(null)
  const activeRef = useRef<HTMLParagraphElement>(null)
  const [lines, setLines] = useState<LyricsLine[] | null>(null)
  const [loading, setLoading] = useState(true)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    let cancelled = false
    getLyrics(videoId)
      .then((l) => { if (!cancelled) setLines(l?.synced ?? null) })
      .catch(() => { if (!cancelled) setLines(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [videoId])

  // Abrir como modal (top layer, foco atrapado, Esc) y pedir pantalla completa si se puede
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (!d.open) d.showModal()
    d.requestFullscreen?.().catch(() => undefined)
    const onCloseEv = () => onCloseRef.current()
    d.addEventListener('close', onCloseEv)
    return () => {
      d.removeEventListener('close', onCloseEv)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  // Al salir, desactivar la reducción de voz
  const setVocal = p.setVocalReduction
  useEffect(() => () => setVocal(false), [setVocal])

  // Tiempo interpolado entre eventos timeupdate (≈4 por segundo) para un relleno suave
  const { currentTime } = usePlayerTime()
  const timeRef = useRef({ t: currentTime, at: performance.now(), playing: p.playback.isPlaying, rate: p.playbackRate })
  timeRef.current = { t: currentTime, at: performance.now(), playing: p.playback.isPlaying, rate: p.playbackRate }

  const nowMs = currentTime * 1000
  const activeIdx = useMemo(() => {
    if (!lines) return -1
    let idx = -1
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].start_ms <= nowMs + 150) idx = i
      else break
    }
    return idx
  }, [lines, nowMs])

  useEffect(() => {
    const el = activeRef.current
    if (!lines || activeIdx < 0 || !el) return
    const start = lines[activeIdx].start_ms
    const end = lineEnd(lines, activeIdx)
    const total = Math.max(1, lines[activeIdx].text.length)
    // Relleno palabra a palabra: cada palabra avanza según la posición de su texto en la línea
    const words = Array.from(el.querySelectorAll<HTMLElement>('[data-w]')).map((w) => ({ el: w, from: Number(w.dataset.from), len: Number(w.dataset.len) }))
    const paint = (prog: number) => {
      const pos = prog * total
      for (const w of words) w.el.style.setProperty('--w', Math.max(0, Math.min(1, (pos - w.from) / Math.max(1, w.len))).toFixed(3))
    }
    if (reduceMotion()) {
      paint(1)
      return
    }
    let raf = 0
    const tick = () => {
      const s = timeRef.current
      const ms = (s.t + (s.playing ? ((performance.now() - s.at) / 1000) * s.rate : 0)) * 1000
      paint(Math.max(0, Math.min(1, (ms - start) / Math.max(1, end - start))))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [lines, activeIdx])

  const cur = p.current
  const visible = lines ? [-1, 0, 1, 2].map((o) => ({ i: activeIdx + o, line: lines[activeIdx + o] })).filter((x) => x.line) : []
  const before = lines && activeIdx < 0 ? lines.slice(0, 3).map((line, i) => ({ i, line })) : null

  return (
    <dialog
      ref={ref}
      className="m-0 p-0 border-0 w-screen h-dvh max-w-none max-h-none bg-bg text-fg backdrop:bg-black overscroll-contain"
      aria-label={t('karaoke.title')}
      // Los eventos de React se propagan por el árbol de componentes: que Esc no cierre también "Ahora suena"
      onCancel={(e) => e.stopPropagation()}
      onClose={(e) => e.stopPropagation()}
    >
      <div className="relative flex h-full flex-col px-5 sm:px-10 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 h-12">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{cur ? Q.itemTitle(cur) : ''}</p>
            <p className="truncate text-xs text-muted">{cur ? Q.itemSubtitle(cur) : ''}{p.playback.duration > 0 && isFinite(p.playback.duration) && <span className="tabular-nums"> · {formatTime(p.playback.duration)}</span>}</p>
          </div>
          {p.canProcessAudio && (
            <button
              type="button"
              className="chip"
              aria-pressed={p.vocalReduction}
              onClick={() => p.setVocalReduction(!p.vocalReduction)}
              title={t('karaoke.vocalHint')}
            >
              <MicVocal className="size-4" aria-hidden /> {t('karaoke.vocal')}
            </button>
          )}
          <button type="button" className="icon-btn" onClick={p.togglePlay} aria-label={p.playback.isPlaying ? t('karaoke.pause') : t('karaoke.play')}>
            {p.playback.isPlaying ? <Pause className="size-5 fill-current" aria-hidden /> : <Play className="size-5 fill-current" aria-hidden />}
          </button>
          <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label={t('karaoke.exit')} title={t('karaoke.exit')} autoFocus>
            <Minimize2 className="size-5" aria-hidden />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col justify-center gap-[0.5em] font-display font-extrabold leading-tight text-[clamp(1.6rem,4.6vw,3.75rem)] text-pretty">
          {loading ? (
            <div className="grid place-items-center"><Spinner className="size-8" label={t('karaoke.loading')} /></div>
          ) : !lines ? (
            <p className="text-center text-2xl text-muted">{t('karaoke.noSynced')}</p>
          ) : (
            (before ?? visible).map(({ i, line }) => {
              const active = i === activeIdx
              const past = i < activeIdx
              return (
                <p
                  key={i}
                  ref={active ? activeRef : undefined}
                  aria-current={active ? 'true' : undefined}
                  className={`transition-[opacity,font-size] duration-300 motion-reduce:transition-none ${active ? '' : `text-[0.55em] ${past ? 'opacity-30' : 'opacity-50'}`}`}
                >
                  {active && line.text ? <KaraokeWords text={line.text} /> : line.text || t('karaoke.instrumental')}
                </p>
              )
            })
          )}
        </div>
        {/* Para lectores de pantalla: la línea actual, sin el relleno visual */}
        <p className="sr-only" aria-live="polite">{lines && activeIdx >= 0 ? lines[activeIdx].text : ''}</p>
      </div>
    </dialog>
  )
}

const WORD_STYLE = {
  backgroundImage: 'linear-gradient(90deg, var(--c-accent) calc(var(--w, 0) * 100%), color-mix(in oklab, var(--c-fg) 45%, transparent) calc(var(--w, 0) * 100%))',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
} as const

/** La línea activa partida en palabras (el relleno de cada una lo pinta el bucle de animación). */
function KaraokeWords({ text }: { text: string }) {
  let pos = 0
  return (
    <>
      {text.split(/(\s+)/).map((part, i) => {
        const from = pos
        pos += part.length
        if (!part.trim()) return part
        return <span key={i} data-w="" data-from={from} data-len={part.length} style={WORD_STYLE}>{part}</span>
      })}
    </>
  )
}
