import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BarChart3, Play, Share2, Sparkles } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePlayer } from '../player/PlayerContext'
import { getErrorMessage } from '../services/api'
import { SongDuration } from '../components/music'
import { StatsPeriod, getStats } from '../services/stats'
import { useAsync } from '../ui/useAsync'
import { Cover, EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, Spinner } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { artistByNameHref } from '../features/artist/artistLinks'
import { toast } from '../ui/toast'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { formatNumber, monthName, weekdayName } from '../i18n/format'
import { BarChart } from '../features/stats/BarChart'
import { Stories, WrappedPeriod, hourLabel } from '../features/stats/Stories'
import { renderShareCard, shareOrDownload } from '../features/stats/shareImage'
import '../features/stats/wrapped.css'

type Selection = string // "y:2026" | "all" | "month" | "week"

function toPeriod(sel: Selection): WrappedPeriod {
  if (sel.startsWith('y:')) return { kind: 'year', year: Number(sel.slice(2)) }
  return { kind: sel as 'all' | 'month' | 'week' }
}

export function WrappedView() {
  const { t } = useTranslation('wrapped')
  const app = useApp()
  const player = usePlayer()
  const enabled = app.hasFeature('stats')
  const thisYear = new Date().getFullYear()
  const [sel, setSel] = useState<Selection>(`y:${thisYear}`)
  const [touched, setTouched] = useState(false)
  const [storiesOpen, setStoriesOpen] = useState(false)
  const [sharing, setSharing] = useState(false)
  const selectId = useId()
  const period = toPeriod(sel)
  useDocumentTitle(t('title'))

  const stats = useAsync(
    () => getStats(period.kind === 'year' ? { year: period.year } : { period: period.kind as StatsPeriod }),
    [sel, app.backendUrl],
    { enabled },
  )
  const data = stats.data

  // Si el año en curso no tiene datos, mostrar el último año con historial
  useEffect(() => {
    if (touched || !data || data.total_plays > 0 || !data.years.length) return
    const latest = Math.max(...data.years)
    if (`y:${latest}` !== sel) setSel(`y:${latest}`)
  }, [data, touched, sel])

  const years = useMemo(() => [...new Set([...(data?.years ?? []), thisYear])].sort((a, b) => b - a), [data, thisYear])
  const periodText = period.kind === 'year' ? String(period.year) : t(`period.${period.kind}`)
  const introText = period.kind === 'year' ? t('intro.year', { year: period.year }) : t(`intro.${period.kind}`)

  const share = useCallback(async () => {
    if (!data) return
    setSharing(true)
    try {
      const blob = await renderShareCard({
        title: introText,
        subtitle: app.me?.name ? t('share.subtitleName', { name: app.me.name }) : t('share.subtitle'),
        bigNumber: formatNumber(Math.round(data.total_minutes)),
        bigLabel: t('minutes.unit', { count: Math.round(data.total_minutes) }),
        tracksTitle: t('topTracks.title'),
        tracks: data.top_tracks.slice(0, 5).map((x) => ({ title: x.track.title, artist: x.track.artist })),
        artistsTitle: t('topArtists.title'),
        artists: data.top_artists.slice(0, 5).map((a) => a.artist),
        footer: 'YT Music Player',
        image: data.top_artists[0]?.thumbnail ?? data.top_tracks[0]?.track.thumbnail ?? null,
      })
      const name = `resumen-${period.kind === 'year' ? period.year : period.kind}.png`
      const r = await shareOrDownload(blob, name, introText)
      if (r === 'downloaded') toast(t('share.downloaded'), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('share.failed')), 'error')
    } finally {
      setSharing(false)
    }
  }, [data, introText, app.me?.name, period, t])

  if (app.health && !enabled) {
    return (
      <div>
        <PageTitle>{t('title')}</PageTitle>
        <EmptyState icon={<Sparkles />} title={t('unavailable.title')}>{t('unavailable.body')}</EmptyState>
      </div>
    )
  }

  const selector = (
    <div className="flex items-center gap-2">
      <label htmlFor={selectId} className="text-sm text-muted">{t('period.label')}</label>
      <select id={selectId} className="input h-10 w-auto" value={sel} onChange={(e) => { setTouched(true); setSel(e.target.value) }}>
        <optgroup label={t('period.years')}>
          {years.map((y) => <option key={y} value={`y:${y}`}>{y}</option>)}
        </optgroup>
        <optgroup label={t('period.recent')}>
          <option value="month">{t('period.month')}</option>
          <option value="week">{t('period.week')}</option>
          <option value="all">{t('period.all')}</option>
        </optgroup>
      </select>
    </div>
  )

  const topSongs = data?.top_tracks.map((x) => x.track) ?? []

  return (
    <div>
      <PageTitle eyebrow={periodText} subtitle={t('subtitle')} actions={selector}>{t('title')}</PageTitle>

      {stats.error ? (
        <ErrorBox onRetry={stats.reload}>{stats.error}</ErrorBox>
      ) : stats.loading || !data ? (
        <SkeletonCards count={5} />
      ) : data.total_plays === 0 ? (
        <EmptyState icon={<BarChart3 />} title={t('empty.title')} action={<TLink to="/" className="btn btn-secondary">{t('empty.action')}</TLink>}>{t('empty.body')}</EmptyState>
      ) : (
        <>
          {/* Portada */}
          <section aria-label={introText} className="wr-slide relative overflow-hidden rounded-3xl text-white p-6 sm:p-10 mb-8 shadow-soft" style={{ ['--wr-h' as string]: 'var(--accent-h, 25)' }}>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/75">{t('intro.eyebrow')}</p>
            <h2 className="font-display text-4xl sm:text-6xl font-extrabold mt-2">{introText}</h2>
            <p className="mt-3 text-white/85 text-lg">
              <span className="font-display text-3xl sm:text-5xl font-extrabold tabular-nums">{formatNumber(Math.round(data.total_minutes))}</span>{' '}
              {t('minutes.unit', { count: Math.round(data.total_minutes) })}
            </p>
            <div className="flex flex-wrap gap-2 mt-6">
              <button type="button" className="btn bg-white text-black hover:bg-white/90" onClick={() => setStoriesOpen(true)}><Sparkles className="size-4" aria-hidden /> {t('actions.stories')}</button>
              <button type="button" className="btn bg-white/15 text-white hover:bg-white/25" onClick={share} disabled={sharing}>
                {sharing ? <Spinner className="size-4 !text-white" /> : <Share2 className="size-4" aria-hidden />} {t('actions.share')}
              </button>
              {topSongs.length > 0 && <button type="button" className="btn bg-white/15 text-white hover:bg-white/25" onClick={() => player.playSongs(topSongs, 0)}><Play className="size-4 fill-current" aria-hidden /> {t('actions.playTop')}</button>}
            </div>
          </section>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-10">
            {[
              [t('minutes.plays'), data.total_plays],
              [t('minutes.tracks'), data.unique_tracks],
              [t('minutes.artists'), data.unique_artists],
              [t('streak.title'), data.longest_streak_days],
            ].map(([k, v]) => (
              <div key={String(k)} className="card p-4">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-2xl sm:text-3xl font-extrabold tabular-nums mt-0.5">{formatNumber(Number(v))}</dd>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
            {data.top_tracks.length > 0 && (
              <Section title={t('topTracks.title')}>
                <ol className="space-y-1">
                  {data.top_tracks.slice(0, 10).map((x, i) => (
                    <li key={x.track.videoId}>
                      <button type="button" className="w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-surface2/80" onClick={() => player.playSongs(topSongs, i)} aria-label={t('playTrack', { title: x.track.title, artist: x.track.artist })}>
                        <span className="w-6 text-center text-sm tabular-nums text-subtle">{i + 1}</span>
                        <Cover src={x.track.thumbnail} size={48} rounded="rounded-lg" className="size-12" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{x.track.title}</span>
                          <span className="block truncate text-xs text-muted">{x.track.artist}<SongDuration song={x.track} prefix=" · " /></span>
                        </span>
                        <span className="text-xs text-subtle tabular-nums">{t('playsShort', { value: formatNumber(x.plays) })}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
            {data.top_artists.length > 0 && (
              <Section title={t('topArtists.title')}>
                <ol className="space-y-1">
                  {data.top_artists.slice(0, 10).map((a, i) => (
                    <li key={a.artist} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
                      <span className="w-6 text-center text-sm tabular-nums text-subtle">{i + 1}</span>
                      <Cover src={a.thumbnail} size={48} rounded="rounded-full" className="size-12" />
                      <TLink to={artistByNameHref(a.artist)} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">{a.artist}</TLink>
                      <span className="text-xs text-subtle tabular-nums">{t('minutesShort', { count: Math.round(a.minutes), value: formatNumber(Math.round(a.minutes)) })}</span>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 mb-10">
            {period.kind !== 'week' && period.kind !== 'month' && (
              <section aria-labelledby="wr-months" className="card p-5">
                <h2 id="wr-months" className="font-bold mb-4">{t('months.caption')}</h2>
                <BarChart values={data.by_month} labels={data.by_month.map((_, i) => monthName(i, 'narrow'))} longLabels={data.by_month.map((_, i) => monthName(i, 'long'))} caption={t('months.caption')} valueLabel={t('playsUnit')} />
              </section>
            )}
            <section aria-labelledby="wr-hours" className="card p-5">
              <h2 id="wr-hours" className="font-bold mb-4">{t('hours.caption')}</h2>
              <BarChart values={data.by_hour} labels={data.by_hour.map((_, i) => hourLabel(i))} longLabels={data.by_hour.map((_, i) => hourLabel(i, 'long'))} labelEvery={6} caption={t('hours.caption')} valueLabel={t('playsUnit')} />
            </section>
            <section aria-labelledby="wr-days" className="card p-5">
              <h2 id="wr-days" className="font-bold mb-4">{t('weekdays.caption')}</h2>
              <BarChart height="h-28" values={data.by_weekday} labels={data.by_weekday.map((_, i) => weekdayName(i, 'short'))} longLabels={data.by_weekday.map((_, i) => weekdayName(i, 'long'))} caption={t('weekdays.caption')} valueLabel={t('playsUnit')} />
            </section>
          </div>

          <Stories open={storiesOpen} onClose={() => setStoriesOpen(false)} stats={data} period={period} onShare={share} sharing={sharing} />
        </>
      )}
    </div>
  )
}
