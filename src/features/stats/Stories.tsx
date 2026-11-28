import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Pause, Play, Share2, X } from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { hiResThumb } from '../../services/api'
import { ListeningStats } from '../../services/stats'
import { Cover, Spinner } from '../../ui/primitives'
import { formatDate, formatNumber, monthName, weekdayName } from '../../i18n/format'
import { BarChart } from './BarChart'

export type WrappedPeriod = { kind: 'year'; year: number } | { kind: 'all' | 'month' | 'week' }

const SLIDE_MS = 6000

interface Slide {
  id: string
  label: string
  shift: number
  content: ReactNode
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Hora del día legible ("21:00" / "9 PM") según el idioma. */
export function hourLabel(h: number, style: 'short' | 'long' = 'short'): string {
  return formatDate(new Date(2024, 0, 1, h), style === 'long' ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' })
}

/** Historias a pantalla completa con el resumen de escucha. */
export function Stories({ open, onClose, stats, period, onShare, sharing }: {
  open: boolean
  onClose: () => void
  stats: ListeningStats
  period: WrappedPeriod
  onShare: () => void
  sharing: boolean
}) {
  const { t } = useTranslation('wrapped')
  const player = usePlayer()
  const ref = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const [manualPause, setManualPause] = useState(false)
  const [holdPause, setHoldPause] = useState(false)
  const [hoverPause, setHoverPause] = useState(false)
  const [focusPause, setFocusPause] = useState(false)
  const [reduced, setReduced] = useState(prefersReducedMotion)
  const pointer = useRef<{ x: number; y: number; t: number; id: number; holdTimer: number | null } | null>(null)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setIndex(0)
      d.showModal()
    }
    if (!open && d.open) d.close()
  }, [open])

  const topSongs = useMemo(() => stats.top_tracks.map((x) => x.track), [stats])
  const playTop = useCallback((i = 0) => { if (topSongs.length) player.playSongs(topSongs, i) }, [player, topSongs])

  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = []
    const intro = period.kind === 'year' ? t('intro.year', { year: period.year }) : t(`intro.${period.kind}`)
    out.push({
      id: 'intro', label: intro, shift: 0,
      content: (
        <div className="wr-anim flex flex-col items-start justify-center h-full gap-4">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-white/75" style={{ ['--d' as string]: 0 }}>{t('intro.eyebrow')}</p>
          <h2 className="font-display text-5xl sm:text-7xl font-extrabold leading-[1.02]" style={{ ['--d' as string]: 1 }}>{intro}</h2>
          <p className="text-lg text-white/80 max-w-md" style={{ ['--d' as string]: 2 }}>{t('intro.body')}</p>
        </div>
      ),
    })
    const days = stats.total_minutes / 1440
    out.push({
      id: 'minutes', label: t('minutes.title'), shift: 40,
      content: (
        <div className="wr-anim flex flex-col justify-center h-full gap-3">
          <p className="text-lg text-white/80" style={{ ['--d' as string]: 0 }}>{t('minutes.lead')}</p>
          <p className="wr-pop font-display text-7xl sm:text-9xl font-extrabold tabular-nums leading-none">{formatNumber(Math.round(stats.total_minutes))}</p>
          <p className="text-2xl font-bold" style={{ ['--d' as string]: 2 }}>{t('minutes.unit', { count: Math.round(stats.total_minutes) })}</p>
          {days >= 1 && <p className="text-white/80" style={{ ['--d' as string]: 3 }}>{t('minutes.days', { value: formatNumber(days, { maximumFractionDigits: 1 }) })}</p>}
          <dl className="grid grid-cols-3 gap-3 mt-6 max-w-md" style={{ ['--d' as string]: 4 }}>
            {[
              [t('minutes.plays'), stats.total_plays],
              [t('minutes.tracks'), stats.unique_tracks],
              [t('minutes.artists'), stats.unique_artists],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-2xl bg-white/12 p-3">
                <dt className="text-xs text-white/75">{k}</dt>
                <dd className="text-2xl font-extrabold tabular-nums">{formatNumber(Number(v))}</dd>
              </div>
            ))}
          </dl>
        </div>
      ),
    })
    const top = stats.top_tracks[0]
    if (top) {
      out.push({
        id: 'top-track', label: t('topTrack.title'), shift: 90,
        content: (
          <div className="wr-anim flex flex-col justify-center h-full gap-4">
            <p className="text-lg text-white/80" style={{ ['--d' as string]: 0 }}>{t('topTrack.lead')}</p>
            <div className="wr-pop w-[min(18rem,60vw,38dvh)]"><Cover src={hiResThumb(top.track.thumbnail, 544)} size={544} rounded="rounded-3xl" className="w-full shadow-lift" /></div>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold line-clamp-2" style={{ ['--d' as string]: 2 }}>{top.track.title}</h2>
            <p className="text-xl text-white/85 truncate" style={{ ['--d' as string]: 3 }}>{top.track.artist}</p>
            <p className="text-white/75" style={{ ['--d' as string]: 4 }}>{t('plays', { count: top.plays, value: formatNumber(top.plays) })}</p>
            <div style={{ ['--d' as string]: 5 }}>
              <button type="button" className="btn bg-white text-black hover:bg-white/90" onClick={() => playTop(0)}><Play className="size-4 fill-current" aria-hidden /> {t('actions.play')}</button>
            </div>
          </div>
        ),
      })
      out.push({
        id: 'top-tracks', label: t('topTracks.title'), shift: 140,
        content: (
          <div className="flex flex-col justify-center h-full gap-4">
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold">{t('topTracks.title')}</h2>
            <ol className="wr-anim space-y-2.5">
              {stats.top_tracks.slice(0, 5).map((x, i) => (
                <li key={x.track.videoId} className="flex items-center gap-3" style={{ ['--d' as string]: i + 1 }}>
                  <span className="w-8 font-display text-3xl font-extrabold tabular-nums">{i + 1}</span>
                  <Cover src={x.track.thumbnail} size={56} rounded="rounded-xl" className="size-14" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold truncate">{x.track.title}</span>
                    <span className="block text-sm text-white/75 truncate">{x.track.artist} · {t('plays', { count: x.plays, value: formatNumber(x.plays) })}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div>
              <button type="button" className="btn bg-white text-black hover:bg-white/90" onClick={() => playTop(0)}><Play className="size-4 fill-current" aria-hidden /> {t('actions.playTop')}</button>
            </div>
          </div>
        ),
      })
    }
    const artist = stats.top_artists[0]
    if (artist) {
      out.push({
        id: 'top-artists', label: t('topArtists.title'), shift: 200,
        content: (
          <div className="flex flex-col justify-center h-full gap-4">
            <p className="text-lg text-white/80">{t('topArtists.lead')}</p>
            <div className="wr-pop flex items-center gap-4">
              <Cover src={hiResThumb(artist.thumbnail, 400)} size={400} rounded="rounded-full" className="size-32 sm:size-40 shadow-lift" />
              <div className="min-w-0">
                <h2 className="font-display text-4xl sm:text-5xl font-extrabold line-clamp-2">{artist.artist}</h2>
                <p className="text-white/80 mt-1">{t('minutesShort', { count: Math.round(artist.minutes), value: formatNumber(Math.round(artist.minutes)) })} · {t('plays', { count: artist.plays, value: formatNumber(artist.plays) })}</p>
              </div>
            </div>
            {stats.top_artists.length > 1 && (
              <ol className="wr-anim space-y-2 mt-2" start={2}>
                {stats.top_artists.slice(1, 5).map((a, i) => (
                  <li key={a.artist} className="flex items-center gap-3" style={{ ['--d' as string]: i + 1 }}>
                    <span className="w-8 font-display text-2xl font-extrabold tabular-nums">{i + 2}</span>
                    <Cover src={a.thumbnail} size={48} rounded="rounded-full" className="size-12" />
                    <span className="min-w-0 flex-1 font-semibold truncate">{a.artist}</span>
                    <span className="text-sm text-white/75 tabular-nums">{t('playsShort', { value: formatNumber(a.plays) })}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ),
      })
    }
    if (stats.top_albums.length) {
      out.push({
        id: 'top-albums', label: t('topAlbums.title'), shift: 250,
        content: (
          <div className="flex flex-col justify-center h-full gap-4">
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold">{t('topAlbums.title')}</h2>
            <ol className="wr-anim grid grid-cols-2 gap-4">
              {stats.top_albums.slice(0, 4).map((a, i) => (
                <li key={`${a.album}-${a.artist}`} style={{ ['--d' as string]: i }}>
                  <Cover src={hiResThumb(a.thumbnail, 300)} size={300} rounded="rounded-2xl" className="w-full shadow-lift" />
                  <p className="mt-2 font-bold truncate">{i + 1}. {a.album}</p>
                  {a.artist && <p className="text-sm text-white/75 truncate">{a.artist}</p>}
                </li>
              ))}
            </ol>
          </div>
        ),
      })
    }
    const monthTotal = stats.by_month.reduce((a, b) => a + b, 0)
    if (monthTotal > 0 && period.kind !== 'week' && period.kind !== 'month') {
      const peak = stats.by_month.indexOf(Math.max(...stats.by_month))
      out.push({
        id: 'months', label: t('months.title'), shift: 300,
        content: (
          <div className="flex flex-col justify-center h-full gap-5">
            <p className="text-lg text-white/80">{t('months.lead')}</p>
            <h2 className="font-display text-4xl sm:text-6xl font-extrabold capitalize">{monthName(peak, 'long')}</h2>
            <BarChart tone="light" height="h-48" values={stats.by_month} labels={stats.by_month.map((_, i) => monthName(i, 'narrow'))} longLabels={stats.by_month.map((_, i) => monthName(i, 'long'))} caption={t('months.caption')} valueLabel={t('playsUnit')} />
          </div>
        ),
      })
    }
    const hourTotal = stats.by_hour.reduce((a, b) => a + b, 0)
    if (hourTotal > 0) {
      const peakH = stats.by_hour.indexOf(Math.max(...stats.by_hour))
      const peakD = stats.by_weekday.indexOf(Math.max(...stats.by_weekday))
      const moment = peakH < 6 ? 'night' : peakH < 12 ? 'morning' : peakH < 20 ? 'afternoon' : 'evening'
      out.push({
        id: 'hours', label: t('hours.title'), shift: 330,
        content: (
          <div className="flex flex-col justify-center h-full gap-5">
            <p className="text-lg text-white/80">{t(`hours.moment.${moment}`)}</p>
            <h2 className="font-display text-4xl sm:text-6xl font-extrabold">{t('hours.peak', { hour: hourLabel(peakH, 'long') })}</h2>
            <BarChart tone="light" height="h-36" values={stats.by_hour} labels={stats.by_hour.map((_, i) => hourLabel(i))} longLabels={stats.by_hour.map((_, i) => hourLabel(i, 'long'))} labelEvery={6} caption={t('hours.caption')} valueLabel={t('playsUnit')} />
            <p className="text-lg mt-2">{t('weekdays.peak', { day: weekdayName(peakD, 'long') })}</p>
            <BarChart tone="light" height="h-20" values={stats.by_weekday} labels={stats.by_weekday.map((_, i) => weekdayName(i, 'narrow'))} longLabels={stats.by_weekday.map((_, i) => weekdayName(i, 'long'))} caption={t('weekdays.caption')} valueLabel={t('playsUnit')} />
          </div>
        ),
      })
    }
    if (stats.longest_streak_days > 1) {
      out.push({
        id: 'streak', label: t('streak.title'), shift: 20,
        content: (
          <div className="wr-anim flex flex-col justify-center h-full gap-3">
            <p className="text-lg text-white/80" style={{ ['--d' as string]: 0 }}>{t('streak.lead')}</p>
            <p className="wr-pop font-display text-8xl sm:text-9xl font-extrabold tabular-nums leading-none">{formatNumber(stats.longest_streak_days)}</p>
            <p className="text-2xl font-bold" style={{ ['--d' as string]: 2 }}>{t('streak.unit', { count: stats.longest_streak_days })}</p>
          </div>
        ),
      })
    }
    if (stats.first_play) {
      const fp = stats.first_play
      out.push({
        id: 'first', label: t('first.title'), shift: 60,
        content: (
          <div className="wr-anim flex flex-col justify-center h-full gap-4">
            <p className="text-lg text-white/80" style={{ ['--d' as string]: 0 }}>{t('first.lead', { date: formatDate(fp.played_at, { dateStyle: 'long' }) })}</p>
            <div className="flex items-center gap-4" style={{ ['--d' as string]: 1 }}>
              <Cover src={hiResThumb(fp.track.thumbnail, 300)} size={300} rounded="rounded-2xl" className="size-28 shadow-lift" />
              <div className="min-w-0">
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold line-clamp-2">{fp.track.title}</h2>
                <p className="text-white/80 truncate">{fp.track.artist}</p>
              </div>
            </div>
          </div>
        ),
      })
    }
    out.push({
      id: 'outro', label: t('outro.title'), shift: 120,
      content: (
        <div className="wr-anim flex flex-col justify-center h-full gap-5">
          <h2 className="font-display text-5xl sm:text-6xl font-extrabold" style={{ ['--d' as string]: 0 }}>{t('outro.title')}</h2>
          <p className="text-lg text-white/80 max-w-md" style={{ ['--d' as string]: 1 }}>{t('outro.body')}</p>
          <div className="flex flex-wrap gap-2" style={{ ['--d' as string]: 2 }}>
            <button type="button" className="btn bg-white text-black hover:bg-white/90" onClick={onShare} disabled={sharing}>
              {sharing ? <Spinner className="size-4 !text-black" /> : <Share2 className="size-4" aria-hidden />} {t('actions.share')}
            </button>
            {topSongs.length > 0 && <button type="button" className="btn bg-white/15 text-white hover:bg-white/25" onClick={() => playTop(0)}><Play className="size-4 fill-current" aria-hidden /> {t('actions.playTop')}</button>}
          </div>
        </div>
      ),
    })
    return out
  }, [stats, period, t, playTop, onShare, sharing, topSongs.length])

  const count = slides.length
  const safeIndex = Math.min(index, count - 1)
  const slide = slides[safeIndex]
  const go = useCallback((d: number) => setIndex((i) => Math.max(0, Math.min(count - 1, i + d))), [count])
  const paused = manualPause || holdPause || hoverPause || focusPause
  const autoAdvance = !reduced && safeIndex < count - 1

  // Teclado: flechas para navegar, espacio para pausar
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setManualPause((p) => !p) }
  }

  // Toques: mantener = pausa; toque a la izquierda/derecha = anterior/siguiente; deslizar
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return
    const holdTimer = window.setTimeout(() => setHoldPause(true), 220)
    pointer.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, holdTimer }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const p = pointer.current
    pointer.current = null
    if (!p || p.id !== e.pointerId) return
    if (p.holdTimer !== null) window.clearTimeout(p.holdTimer)
    setHoldPause(false)
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    const dt = performance.now() - p.t
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) { onClose(); return }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return }
    if (dt < 250 && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
      go(e.clientX - rect.left < rect.width * 0.3 ? -1 : 1)
    }
  }
  const onPointerCancel = () => {
    if (pointer.current?.holdTimer) window.clearTimeout(pointer.current.holdTimer)
    pointer.current = null
    setHoldPause(false)
  }

  return (
    <dialog
      ref={ref}
      className="wrapped-stories"
      aria-label={t('stories.label')}
      aria-roledescription={t('stories.roledescription')}
      onClose={onClose}
      onKeyDown={onKeyDown}
    >
      {open && slide && (
        <div className="wr-stage relative h-full w-full max-w-[34rem] mx-auto flex flex-col">
          {/* Progreso */}
          <div className="absolute inset-x-0 top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div className="flex gap-1" aria-hidden>
              {slides.map((s, i) => (
                <div key={s.id} className="wr-seg h-1 flex-1 rounded-full overflow-hidden">
                  <div
                    className={`wr-seg-fill h-full ${i < safeIndex ? 'done' : i === safeIndex ? (autoAdvance ? 'active' : 'done') : ''}`}
                    key={i === safeIndex ? `a-${safeIndex}` : undefined}
                    style={i === safeIndex ? { ['--wr-dur' as string]: `${SLIDE_MS}ms`, ['--wr-state' as string]: paused ? 'paused' : 'running' } : undefined}
                    onAnimationEnd={i === safeIndex && autoAdvance ? () => go(1) : undefined}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1 mt-2">
              <p className="flex-1 text-xs font-semibold text-white/80 tabular-nums">{t('stories.position', { current: safeIndex + 1, total: count })}</p>
              {!reduced && (
                <button type="button" className="icon-btn icon-btn-sm text-white hover:bg-white/15" onClick={() => setManualPause((p) => !p)} aria-pressed={manualPause} aria-label={manualPause ? t('stories.resume') : t('stories.pause')}>
                  {manualPause ? <Play className="size-5 fill-current" aria-hidden /> : <Pause className="size-5 fill-current" aria-hidden />}
                </button>
              )}
              <button type="button" className="icon-btn icon-btn-sm text-white hover:bg-white/15" onClick={onShare} disabled={sharing} aria-label={t('actions.share')}>
                {sharing ? <Spinner className="size-5 !text-white" /> : <Share2 className="size-5" aria-hidden />}
              </button>
              <button type="button" className="icon-btn icon-btn-sm text-white hover:bg-white/15" onClick={onClose} aria-label={t('stories.close')} autoFocus>
                <X className="size-5" aria-hidden />
              </button>
            </div>
          </div>

          {/* Historia actual */}
          <div
            key={slide.id}
            className="wr-slide relative flex-1 min-h-0 overflow-hidden sm:my-4 sm:rounded-[2rem] px-6 sm:px-10 pt-24 pb-24"
            style={{ ['--shift' as string]: slide.shift }}
            role="group"
            aria-roledescription={t('stories.slide')}
            aria-label={t('stories.position', { current: safeIndex + 1, total: count })}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHoverPause(true) }}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHoverPause(false); onPointerCancel() }}
            onFocus={(e) => { if (e.target !== e.currentTarget) setFocusPause(true) }}
            onBlur={() => setFocusPause(false)}
          >
            {slide.content}
          </div>
          <p className="sr-only" aria-live="polite">{t('stories.announce', { current: safeIndex + 1, total: count, title: slide.label })}</p>

          {/* Navegación visible (teclado y lectores de pantalla) */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" className="icon-btn bg-white/15 text-white hover:bg-white/25 disabled:opacity-30" onClick={() => go(-1)} disabled={safeIndex === 0} aria-label={t('stories.previous')}>
              <ChevronLeft className="size-6" aria-hidden />
            </button>
            <button type="button" className="icon-btn bg-white/15 text-white hover:bg-white/25 disabled:opacity-30" onClick={() => (safeIndex === count - 1 ? onClose() : go(1))} aria-label={safeIndex === count - 1 ? t('stories.close') : t('stories.next')}>
              {safeIndex === count - 1 ? <X className="size-6" aria-hidden /> : <ChevronRight className="size-6" aria-hidden />}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
