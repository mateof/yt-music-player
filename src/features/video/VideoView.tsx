import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize, TriangleAlert } from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { Spinner } from '../../ui/primitives'

// Más desfase que esto entre el vídeo y el audio: se recoloca el vídeo
const MAX_DRIFT_S = 0.35

/**
 * Vídeo del elemento que suena, en silencio y sincronizado con el audio (que sigue sonando por el
 * reproductor de siempre: ecualizador, fundidos, pantalla de bloqueo…). El servidor reenvía solo la
 * pista de vídeo, sin guardarla.
 */
export function VideoView({ src, aspect }: { src: string; aspect?: number | null }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const ref = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    setState('loading')
  }, [src])

  useEffect(() => {
    const sync = () => {
      const v = ref.current
      const a = p.mediaElement()
      if (!v || !a || v.readyState < 1) return
      if (v.playbackRate !== a.playbackRate) v.playbackRate = a.playbackRate
      // Mientras carga tras un salto no se vuelve a saltar (no acabaría nunca), salvo si se ha ido muy lejos
      const drift = Math.abs(v.currentTime - a.currentTime)
      const settled = !v.seeking && v.readyState >= 3
      if (drift > MAX_DRIFT_S && (settled || drift > 5)) v.currentTime = a.currentTime
      if (a.paused && !v.paused) v.pause()
      else if (!a.paused && v.paused && !v.ended) v.play().catch(() => {})
    }
    const id = window.setInterval(sync, 250)
    return () => window.clearInterval(id)
  }, [p, src])

  const fullscreen = () => {
    const v = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (!v) return
    if (v.requestFullscreen) v.requestFullscreen().catch(() => {})
    else v.webkitEnterFullscreen?.()
  }

  return (
    <div className="relative w-full overflow-hidden rounded-[1.5rem] bg-black shadow-lift" style={{ aspectRatio: aspect && aspect > 0 ? String(aspect) : '16 / 9' }}>
      <video
        ref={ref}
        key={src}
        src={src}
        muted
        playsInline
        disablePictureInPicture
        preload="auto"
        className="absolute inset-0 size-full object-contain"
        onLoadedMetadata={(e) => {
          const a = p.mediaElement()
          if (a) e.currentTarget.currentTime = a.currentTime
        }}
        onCanPlay={() => setState('ready')}
        onWaiting={() => setState('loading')}
        onPlaying={() => setState('ready')}
        onError={() => setState('error')}
        aria-label={t('video.label')}
      />
      {state === 'loading' && (
        <div className="absolute inset-0 grid place-items-center text-white/80" role="status">
          <span className="flex items-center gap-2 text-sm"><Spinner className="size-5" /> {t('video.loading')}</span>
        </div>
      )}
      {state === 'error' && (
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/85" role="alert">
          <span className="flex flex-col items-center gap-2"><TriangleAlert className="size-6" aria-hidden /> {t('video.error')}</span>
        </div>
      )}
      <button type="button" className="absolute bottom-2 right-2 icon-btn icon-btn-sm bg-black/50 text-white hover:bg-black/70" onClick={fullscreen} aria-label={t('video.fullscreen')} title={t('video.fullscreen')}>
        <Maximize className="size-4" aria-hidden />
      </button>
    </div>
  )
}
