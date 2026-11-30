import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CalendarClock, ChevronUp, Mic, Play, Podcast as PodcastIcon, Sparkles, Tv, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  ChannelInfo, Song, getChannelEpisodes, getChannelInfo, getErrorMessage, getLibraryChannels, getLibraryPodcasts,
  getPodcastDetails, getPodcastEpisodes, getShowRelated, hiResThumb, isOfflineSupported, isSongOffline, saveSongOffline,
} from '../services/api'
import { toast } from '../ui/toast'
import { usePlayer } from '../player/PlayerContext'
import { useApp } from '../context/AppContext'
import { useAsync } from '../ui/useAsync'
import { Cover, EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonHero, SkeletonRows, Spinner } from '../ui/primitives'
import { CardGrid, CardRow, CardRowItem, MediaCard, SongList } from '../components/music'
import { SubscribeButton } from '../features/channels/SubscribeButton'
import { SavePodcastButton } from '../features/channels/SavePodcastButton'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { TLink } from '../ui/navigation'

export function PodcastsView() {
  const podcasts = useAsync(() => getLibraryPodcasts(200), [], { cacheKey: 'podcasts:shows' })
  const channels = useAsync(() => getLibraryChannels(200), [], { cacheKey: 'podcasts:channels' })
  const { t } = useTranslation('podcasts')
  useDocumentTitle(t('title'))
  return (
    <div>
      <PageTitle eyebrow={t('subscriptions')}>{t('title')}</PageTitle>
      <Section title={<span className="inline-flex items-center gap-2"><Mic className="size-5 text-accent" aria-hidden /> {t('myShows')}</span>}>
        {podcasts.error && <ErrorBox onRetry={podcasts.reload}>{podcasts.error}</ErrorBox>}
        {podcasts.loading ? <SkeletonCards count={6} /> : (podcasts.data?.length ?? 0) === 0 ? (
          <EmptyState icon={<PodcastIcon />} title={t('noPodcasts')}>{t('noPodcastsHint')}</EmptyState>
        ) : (
          <CardGrid>
            {podcasts.data!.map((p, i) => (
              <div key={p.podcastId} style={{ ['--i' as string]: i }}>
                <MediaCard to={`/podcast/${encodeURIComponent(p.podcastId)}`} title={p.title} subtitle={p.author} image={hiResThumb(p.thumbnail, 300)} priority={i < 3} />
              </div>
            ))}
          </CardGrid>
        )}
      </Section>
      <Section title={<span className="inline-flex items-center gap-2"><Tv className="size-5 text-accent" aria-hidden /> {t('myChannels')}</span>}>
        {channels.error && <ErrorBox onRetry={channels.reload}>{channels.error}</ErrorBox>}
        {channels.loading ? <SkeletonCards count={6} /> : (channels.data?.length ?? 0) === 0 ? (
          <EmptyState icon={<Tv />} title={t('noChannels')} />
        ) : (
          <CardGrid>
            {channels.data!.map((c, i) => (
              <div key={c.channelId} style={{ ['--i' as string]: i }}>
                <MediaCard round to={`/channel/${encodeURIComponent(c.channelId)}`} title={c.title} subtitle={t('channel')} image={hiResThumb(c.thumbnail, 300)} />
              </div>
            ))}
          </CardGrid>
        )}
      </Section>
    </div>
  )
}

function ShowHeader({ title, author, authorId, description, thumbnail, episodes, scheduleId, kind }: {
  title: string; author?: string; authorId?: string | null; description?: string; thumbnail: string | null; episodes: Song[]; scheduleId: string; kind: 'podcast' | 'channel'
}) {
  const player = usePlayer()
  const app = useApp()
  const { t } = useTranslation('podcasts')
  const [related, setRelated] = useState(false)
  return (
    <>
    <header className="flex flex-col sm:flex-row gap-6 items-center sm:items-end text-center sm:text-left mb-8">
      <Cover src={hiResThumb(thumbnail, 480)} size={240} priority rounded={kind === 'channel' ? 'rounded-full' : 'rounded-3xl'} className="size-44 sm:size-52 shadow-lift" />
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{kind === 'channel' ? t('channel') : t('podcast')}</p>
        <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold mt-1 outline-none">{title}</h1>
        {author && (
          <p className="text-sm text-muted mt-1">
            {authorId
              ? <TLink to={`/channel/${encodeURIComponent(authorId)}`} className="font-semibold text-fg hover:underline">{author}</TLink>
              : author}
          </p>
        )}
        {description && <p className="text-sm text-muted mt-2 line-clamp-3 max-w-3xl">{description}</p>}
        <div className="flex flex-wrap gap-2 mt-5 justify-center sm:justify-start">
          {episodes[0] && <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playSongs(episodes, 0)}><Play className="size-5 fill-current" aria-hidden /> {t('latestEpisode')}</button>}
          {isOfflineSupported() && episodes.length > 0 && <SaveLatestOffline episodes={episodes} />}
          {app.isAdmin && (
            <button type="button" className="btn btn-secondary h-12" onClick={() => app.openScheduleDraft({ type: 'podcast', source_id: scheduleId, name: title, max_episodes: 5 })}>
              <CalendarClock className="size-4" aria-hidden /> {t('scheduleDownloads')}
            </button>
          )}
          {kind === 'podcast' && <SavePodcastButton podcastId={scheduleId} name={title} />}
          {kind === 'channel' && <SubscribeButton channelId={scheduleId} name={title} />}
          <button type="button" className="btn btn-secondary h-12" aria-expanded={related} aria-controls="show-related" onClick={() => setRelated((v) => !v)}>
            {related ? <ChevronUp className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {related ? t('hideRelated') : t('related')}
          </button>
        </div>
      </div>
    </header>
    {related && <RelatedShows showId={scheduleId} videoId={episodes[0]?.videoId} />}
    </>
  )
}

/** Podcasts y episodios relacionados (la pestaña «Relacionado» de YouTube Music), al pedirlos. */
function RelatedShows({ showId, videoId }: { showId: string; videoId?: string }) {
  const { t } = useTranslation('podcasts')
  const res = useAsync(() => getShowRelated(showId, videoId), [showId], { cacheKey: `podcasts:related:${showId}` })
  const d = res.data
  return (
    <div id="show-related" className="mb-8">
      {res.error ? <ErrorBox onRetry={res.reload}>{t('relatedError')}</ErrorBox>
        : res.loading || !d ? <SkeletonCards count={4} />
        : !d.podcasts.length && !d.episodes.length ? <p className="text-sm text-muted">{t('noRelated')}</p>
        : (
          <>
            {d.podcasts.length > 0 && (
              <Section title={t('relatedPodcasts')}>
                <CardRow label={t('relatedPodcasts')}>
                  {d.podcasts.map((p, i) => (
                    <CardRowItem key={p.podcastId} index={i}>
                      <MediaCard to={`/podcast/${encodeURIComponent(p.podcastId)}`} title={p.title} subtitle={p.author ?? undefined} image={hiResThumb(p.thumbnail, 300)} />
                    </CardRowItem>
                  ))}
                </CardRow>
              </Section>
            )}
            {d.episodes.length > 0 && (
              <Section title={t('relatedEpisodes')}>
                <SongList songs={d.episodes.slice(0, 10)} contextLabel={t('relatedEpisodes')} />
              </Section>
            )}
          </>
        )}
    </div>
  )
}

const LATEST_OFFLINE = 3

/** Guarda en el dispositivo los últimos episodios (los que falten) para escucharlos sin conexión. */
function SaveLatestOffline({ episodes }: { episodes: Song[] }) {
  const { t } = useTranslation('podcasts')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const latest = episodes.filter((e) => e.videoId).slice(0, LATEST_OFFLINE)
  const pending = latest.filter((e) => !isSongOffline(e.videoId))

  const save = async () => {
    setProgress({ done: 0, total: pending.length })
    let failed = 0
    for (let i = 0; i < pending.length; i++) {
      try {
        await saveSongOffline(pending[i])
      } catch {
        failed++
      }
      setProgress({ done: i + 1, total: pending.length })
    }
    setProgress(null)
    if (failed) toast(t('offline.partial', { saved: pending.length - failed, total: pending.length }), 'error')
    else toast(t('offline.done', { count: pending.length }), 'success')
  }

  if (!latest.length) return null
  return (
    <button type="button" className="btn btn-secondary h-12" onClick={save} disabled={!!progress || pending.length === 0} title={t('offline.hint')}>
      {progress ? <><Spinner className="size-4" /> {t('offline.saving', { done: progress.done, total: progress.total })}</> : <><WifiOff className="size-4" aria-hidden /> {pending.length === 0 ? t('offline.saved') : t('offline.save', { count: latest.length })}</>}
    </button>
  )
}

/** Añade episodios sin repetir (por videoId). */
function appendEpisodes(prev: Song[], more: Song[], artist: string): Song[] {
  const seen = new Set(prev.map((e) => e.videoId))
  return [...prev, ...more.filter((e) => e.videoId && !seen.has(e.videoId)).map((e) => ({ ...e, artist: e.artist || artist }))]
}

/** Paginación de episodios con scroll infinito (y botón de reserva / reintento). */
function usePagedEpisodes(fetchPage: (cont: string) => Promise<{ episodes: Song[]; continuation: string | null; hasMore: boolean }>, artist: string) {
  const [episodes, setEpisodes] = useState<Song[]>([])
  const [cont, setCont] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)

  const reset = useCallback((initial: Song[], next: string | null | undefined) => {
    setEpisodes(initial.map((e) => ({ ...e, artist: e.artist || artist })))
    setCont(next ?? null)
    setFailed(false)
  }, [artist])

  const loadMore = async () => {
    if (!cont || loadingMore) return
    setLoadingMore(true)
    setFailed(false)
    try {
      const r = await fetchPage(cont)
      setEpisodes((prev) => appendEpisodes(prev, r.episodes, artist))
      setCont(r.hasMore ? r.continuation : null)
    } catch {
      setFailed(true) // sin reintento automático: el botón queda para reintentar
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    const el = sentinel.current
    if (!el || !cont || failed) return
    const io = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) loadMore() }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  })

  return { episodes, hasMore: !!cont, loadingMore, failed, sentinel, loadMore, reset }
}

function MoreEpisodes({ pages }: { pages: ReturnType<typeof usePagedEpisodes> }) {
  const { t } = useTranslation('podcasts')
  return (
    <div ref={pages.sentinel} className="flex flex-col items-center gap-2 py-6">
      {pages.loadingMore && <Spinner />}
      {pages.failed && <p className="text-sm text-danger" role="alert">{t('loadMoreFailed')}</p>}
      {pages.hasMore && !pages.loadingMore && <button type="button" className="btn btn-secondary" onClick={pages.loadMore}>{t('loadMore')}</button>}
    </div>
  )
}

export function PodcastView() {
  const { podcastId = '' } = useParams<{ podcastId: string }>()
  const res = useAsync(() => getPodcastDetails(podcastId), [podcastId])
  const { t } = useTranslation('podcasts')
  useDocumentTitle(res.data?.title)
  const p = res.data
  const pages = usePagedEpisodes((c) => getPodcastEpisodes(podcastId, c), p?.title ?? '')
  const { reset } = pages
  useEffect(() => {
    if (p) reset(p.episodes, p.hasMore ? p.continuation : null)
  }, [p, reset])
  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (res.loading || !p) return <><SkeletonHero /><SkeletonRows count={8} /></>
  const episodes = pages.episodes.length ? pages.episodes : p.episodes
  return (
    <div>
      <ShowHeader key={podcastId} title={p.title} author={p.author} authorId={p.type === 'channel' ? null : p.authorId} description={p.description} thumbnail={p.thumbnail} episodes={episodes} scheduleId={podcastId} kind={p.type === 'channel' ? 'channel' : 'podcast'} />
      <Section title={t('episodes')}><SongList songs={episodes} contextLabel={t('episodes')} emptyText={t('noEpisodes')} /></Section>
      <MoreEpisodes pages={pages} />
    </div>
  )
}

export function ChannelView() {
  const { channelId = '' } = useParams<{ channelId: string }>()
  const navigate = useNavigate()
  const [info, setInfo] = useState<ChannelInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { t } = useTranslation('podcasts')
  useDocumentTitle(info?.title)
  const pages = usePagedEpisodes((c) => getChannelEpisodes(channelId, c), info?.title ?? '')
  const { reset } = pages

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    reset([], null)
    // Los episodios se piden a la vez; si es un canal de artista, se abre su página de artista
    const episodes = getChannelEpisodes(channelId)
    episodes.catch(() => {})
    getChannelInfo(channelId)
      .then(async (i) => {
        if (cancelled) return
        if (i.isArtist) {
          navigate(`/artist/${encodeURIComponent(channelId)}`, { replace: true })
          return
        }
        const e = await episodes
        if (cancelled) return
        setInfo(i)
        reset(e.episodes.map((ep) => ({ ...ep, artist: ep.artist || i.title })), e.hasMore ? e.continuation : null)
      })
      .catch((e) => !cancelled && setError(getErrorMessage(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [channelId]) // eslint-disable-line react-hooks/exhaustive-deps -- reset cambia con el título del canal

  if (error) return <ErrorBox>{error}</ErrorBox>
  if (loading || !info) return <><SkeletonHero /><SkeletonRows count={8} /></>
  return (
    <div>
      <ShowHeader key={channelId} title={info.title} description={info.description} thumbnail={info.thumbnail} episodes={pages.episodes} scheduleId={channelId} kind="channel" />
      <Section title={t('episodes')}><SongList songs={pages.episodes} contextLabel={t('episodes')} /></Section>
      <MoreEpisodes pages={pages} />
    </div>
  )
}
