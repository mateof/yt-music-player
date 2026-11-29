import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Lyrics, getLyrics } from '../../services/api'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import { EmptyState, Spinner } from '../../ui/primitives'
import { LyricsToolbar, useLyricsTranslation } from '../../features/lyrics/LyricsTools'

/** Letras de la canción actual; si están sincronizadas resalta la línea y permite saltar a ella. */
export function LyricsPanel({ videoId, large = false }: { videoId: string; large?: boolean }) {
  const { t } = useTranslation('player')
  const player = usePlayer()
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const activeRef = useRef<HTMLButtonElement | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const userScrolledAt = useRef(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(false)
    setLyrics(null)
    getLyrics(videoId)
      .then((l) => { if (!cancelled) setLyrics(l) })
      .catch(() => { if (!cancelled) setError(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => {
      cancelled = true
    }
  }, [videoId])

  const { currentTime } = usePlayerTime()
  const timeMs = currentTime * 1000
  const activeIdx = useMemo(() => {
    const synced = lyrics?.synced
    if (!synced) return -1
    let idx = -1
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].start_ms <= timeMs + 250) idx = i
      else break
    }
    return idx
  }, [lyrics, timeMs])

  useEffect(() => {
    // No pelear con el usuario si acaba de desplazar la letra
    if (Date.now() - userScrolledAt.current < 4000) return
    activeRef.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [activeIdx])

  // v1.3.0: traducción en el dispositivo y karaoke
  const lines = useMemo(() => lyrics?.synced ? lyrics.synced.map((l) => l.text) : (lyrics?.lyrics ?? '').split(/\r?\n/), [lyrics])
  const translation = useLyricsTranslation(videoId, lines)
  const tr = translation.translations

  if (loading) return <div className="grid place-items-center py-16"><Spinner className="size-6" /></div>
  if (error || !lyrics || !lyrics.lyrics) {
    return <EmptyState icon={<Mic2 />} title={t('lyrics.none')}>{error ? t('lyrics.error') : t('lyrics.unavailable')}</EmptyState>
  }

  const size = large ? 'text-2xl sm:text-3xl leading-snug' : 'text-lg leading-relaxed'

  return (
    <div ref={containerRef} className="h-full overflow-y-auto overscroll-contain px-1 py-6" onWheel={() => { userScrolledAt.current = Date.now() }} onTouchMove={() => { userScrolledAt.current = Date.now() }}>
      <LyricsToolbar videoId={videoId} translation={translation} synced={!!lyrics.synced?.length} />
      {lyrics.synced ? (
        <div className="space-y-3" role="list" aria-label={t('lyrics.synced')}>
          {lyrics.synced.map((line, i) => {
            const active = i === activeIdx
            const past = i < activeIdx
            return (
              <button
                key={i}
                ref={active ? activeRef : undefined}
                type="button"
                role="listitem"
                onClick={() => player.seek(line.start_ms / 1000)}
                aria-current={active ? 'true' : undefined}
                className={`block w-full text-left font-display font-bold ${size} transition-[color,opacity,scale] duration-300 origin-left ${active ? 'text-fg scale-[1.02]' : past ? 'text-fg/45' : 'text-fg/30 hover:text-fg/60'}`}
              >
                {line.text || '♪'}
                {tr?.[i] && <span className="block mt-0.5 text-[0.6em] font-semibold text-fg/60" lang={translation.target}>{tr[i]}</span>}
              </button>
            )
          })}
        </div>
      ) : (
        tr ? (
          <div className={`font-display font-semibold text-fg/80 ${size}`}>
            {lines.map((l, i) => (
              <p key={i} className="min-h-[1em]">
                {l}
                {tr[i] && <span className="block text-[0.7em] text-fg/55" lang={translation.target}>{tr[i]}</span>}
              </p>
            ))}
          </div>
        ) : (
          <p className={`whitespace-pre-line font-display font-semibold text-fg/80 ${size}`}>{lyrics.lyrics}</p>
        )
      )}
      {lyrics.source && <p className="mt-8 text-xs text-subtle">{lyrics.source}</p>}
    </div>
  )
}
