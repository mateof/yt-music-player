import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { useSearchParams } from 'react-router-dom'
import { Play, Search as SearchIcon, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { SearchAll, SearchCategory, SearchItem, Song, getErrorMessage, getExplore, hiResThumb, normalizePlaylistId, searchAll, searchCategory } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useAsync } from '../ui/useAsync'
import { Cover, EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonRows, Spinner } from '../ui/primitives'
import { TLink, useTransitionNavigate } from '../ui/navigation'
import { CardGrid, CardRow, CardRowItem, MediaCard, SongDuration, SongList } from '../components/music'
import { SearchBox } from '../components/shell/SearchBox'
import { useDocumentTitle } from '../ui/useDocumentTitle'

const FILTERS = [
  { id: 'all' },
  { id: 'songs' },
  { id: 'videos' },
  { id: 'albums' },
  { id: 'artists' },
  { id: 'playlists' },
  { id: 'podcasts' },
  { id: 'episodes' },
  { id: 'channels' },
] as const
type FilterId = (typeof FILTERS)[number]['id']

const RECENT_KEY = 'yt-music-recent-searches'

function getRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(v) ? v.slice(0, 10) : []
  } catch {
    return []
  }
}
function pushRecent(q: string): void {
  const list = [q, ...getRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 10)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    // ignorar
  }
}

function itemLink(item: SearchItem): string {
  switch (item.resultType) {
    case 'album': return `/album/${encodeURIComponent(item.albumId)}`
    case 'artist': return `/artist/${encodeURIComponent(item.artistId)}`
    case 'playlist': return `/playlist/${encodeURIComponent(normalizePlaylistId(item.playlistId))}`
    case 'podcast': return `/podcast/${encodeURIComponent(item.podcastId)}`
    default: return item.albumId ? `/album/${encodeURIComponent(item.albumId)}` : '#'
  }
}

function TopResult({ item, data }: { item: SearchItem; data: SearchAll }) {
  const player = usePlayer()
  const { t } = useTranslation('search')
  const isSong = item.resultType === 'song' || item.resultType === 'video' || item.resultType === 'episode'
  const title = 'title' in item ? item.title : item.name
  const subtitle = item.resultType === 'artist' ? `${t('type.artist')}${item.subscribers ? ` · ${item.subscribers}` : ''}` : item.resultType === 'album' ? `${t('type.album')} · ${item.artist ?? ''}` : item.resultType === 'playlist' ? `${t('type.playlist')} · ${item.author ?? ''}` : item.resultType === 'podcast' ? t('type.podcast') : 'artist' in item ? item.artist : ''
  const body = (
    <>
      <Cover src={hiResThumb(item.thumbnail, 320)} size={160} priority rounded={item.resultType === 'artist' ? 'rounded-full' : 'rounded-2xl'} className="size-28 shadow-lift" />
      <div className="min-w-0 mt-4">
        <p className="text-2xl font-extrabold truncate">{title}</p>
        <p className="text-sm text-muted truncate mt-0.5 capitalize-first">
          {subtitle}
          {isSong && 'videoId' in item && <SongDuration song={item as Song} prefix=" · " />}
        </p>
      </div>
    </>
  )
  return (
    <div className="group relative card p-5 min-w-0 max-w-full hover:bg-surface2/80 transition-colors">
      {isSong ? (
        <button type="button" className="block text-left w-full" onClick={() => player.playSongs([item as never, ...data.songs.filter((s) => s.videoId !== (item as { videoId: string }).videoId)], 0)}>{body}</button>
      ) : (
        <TLink to={itemLink(item)} className="block">{body}</TLink>
      )}
      {isSong && (
        <span className="absolute right-5 bottom-5 grid place-items-center size-12 rounded-full bg-accent text-on-accent shadow-lift pointer-events-none reveal" aria-hidden><Play className="size-5 fill-current ml-0.5" /></span>
      )}
    </div>
  )
}

type CardItem = SearchAll['albums'][number] | SearchAll['artists'][number] | SearchAll['playlists'][number] | SearchAll['podcasts'][number] | SearchAll['channels'][number]
type T = TFunction<'search'>

function cardFor(kind: 'albums' | 'artists' | 'playlists' | 'podcasts' | 'channels', item: CardItem, t: T): JSX.Element {
  if (kind === 'channels') {
    const c = item as SearchAll['channels'][number]
    return <MediaCard key={c.channelId} round to={`/channel/${encodeURIComponent(c.channelId)}`} title={c.title} subtitle={c.handle ?? t('type.channel')} image={hiResThumb(c.thumbnail, 300)} />
  }
  if (kind === 'albums') {
    const a = item as SearchAll['albums'][number]
    return <MediaCard key={a.albumId} to={`/album/${encodeURIComponent(a.albumId)}`} title={a.title} subtitle={[a.type, a.year, a.artist].filter(Boolean).join(' · ')} image={hiResThumb(a.thumbnail, 300)} />
  }
  if (kind === 'artists') {
    const a = item as SearchAll['artists'][number]
    return <MediaCard key={a.artistId} round to={`/artist/${encodeURIComponent(a.artistId)}`} title={a.name} subtitle={a.subscribers ? t('subscribers', { value: a.subscribers }) : t('type.artist')} image={hiResThumb(a.thumbnail, 300)} />
  }
  if (kind === 'playlists') {
    const p = item as SearchAll['playlists'][number]
    return <MediaCard key={p.playlistId} to={`/playlist/${encodeURIComponent(normalizePlaylistId(p.playlistId))}`} title={p.title} subtitle={[p.author, p.itemCount ? t('songsCount', { value: p.itemCount }) : null].filter(Boolean).join(' · ')} image={hiResThumb(p.thumbnail, 300)} />
  }
  const p = item as SearchAll['podcasts'][number]
  return <MediaCard key={p.podcastId} to={`/podcast/${encodeURIComponent(p.podcastId)}`} title={p.title} subtitle={p.author ?? t('type.podcast')} image={hiResThumb(p.thumbnail, 300)} />
}

function SeeAll({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('search')
  return <button type="button" className="btn btn-ghost btn-sm" onClick={onClick}>{t('seeAll')}</button>
}

/** Pestaña «Todo»: un poco de cada categoría, con «Ver todo» para abrir la categoría completa. */
function Results({ q, onFilter }: { q: string; onFilter: (id: FilterId) => void }) {
  const { t } = useTranslation('search')
  const res = useAsync(() => searchAll(q), [q], { cacheKey: `search:${q}` })
  if (res.loading) return <div className="space-y-8"><SkeletonRows count={5} /><SkeletonCards count={5} /></div>
  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  const d = res.data
  if (!d) return null
  const empty = !d.top && !d.songs.length && !d.albums.length && !d.artists.length && !d.playlists.length && !d.videos.length && !d.podcasts.length && !d.episodes.length && !d.channels.length
  if (empty) return <EmptyState icon={<SearchIcon />} title={t('noResults', { q })}>{t('tryOther')}</EmptyState>

  const row = (kind: 'albums' | 'artists' | 'playlists' | 'podcasts' | 'channels') => d[kind].length > 0 && (
    <Section title={t(`filter.${kind}`)} action={<SeeAll onClick={() => onFilter(kind)} />}>
      <CardRow label={t('results')}>{(d[kind] as CardItem[]).slice(0, 10).map((item, i) => {
        const el = cardFor(kind, item, t)
        return <CardRowItem key={el.key} index={i}>{el}</CardRowItem>
      })}</CardRow>
    </Section>
  )

  return (
    <div>
      {(d.top || d.songs.length > 0) && (
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-6 mb-10 items-start">
          {d.top && (
            <section aria-labelledby="top-result" className="min-w-0">
              <h2 id="top-result" className="section-title mb-4">{t('topResult')}</h2>
              <TopResult item={d.top} data={d} />
            </section>
          )}
          {d.songs.length > 0 && (
            <section aria-labelledby="songs-h" className="min-w-0">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 id="songs-h" className="section-title">{t('filter.songs')}</h2>
                <SeeAll onClick={() => onFilter('songs')} />
              </div>
              <SongList songs={d.songs.slice(0, 5)} contextLabel={t('filter.songs')} />
            </section>
          )}
        </div>
      )}
      {row('artists')}
      {row('albums')}
      {row('playlists')}
      {d.videos.length > 0 && (
        <Section title={t('filter.videos')} action={<SeeAll onClick={() => onFilter('videos')} />}>
          <SongList songs={d.videos.slice(0, 6)} contextLabel={t('filter.videos')} />
        </Section>
      )}
      {row('podcasts')}
      {d.episodes.length > 0 && (
        <Section title={t('filter.episodes')} action={<SeeAll onClick={() => onFilter('episodes')} />}>
          <SongList songs={d.episodes.slice(0, 6)} contextLabel={t('filter.episodes')} />
        </Section>
      )}
      {row('channels')}
    </div>
  )
}

function itemKey(item: object): string {
  const o = item as Record<string, unknown>
  return String(o.videoId ?? o.playlistId ?? o.albumId ?? o.artistId ?? o.podcastId ?? o.channelId ?? JSON.stringify(o))
}

const categoryCache = new Map<string, { at: number; items: object[]; next: number | null }>()
const CATEGORY_TTL = 15 * 60_000

/** Una categoría completa con scroll infinito (de 20 en 20). */
function CategoryResults({ q, category }: { q: string; category: SearchCategory }) {
  const { t } = useTranslation('search')
  const cacheKey = `${q}|${category}`
  const [cached] = useState(() => {
    const hit = categoryCache.get(cacheKey)
    return hit && Date.now() - hit.at < CATEGORY_TTL ? hit : null
  })
  const [items, setItems] = useState<object[]>(cached?.items ?? [])
  const [next, setNext] = useState<number | null>(cached?.next ?? null)
  const [loading, setLoading] = useState(!cached)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const gen = useRef(0)

  const load = useCallback(async () => {
    const g = ++gen.current
    setLoading(true)
    setError(null)
    setItems([])
    setNext(null)
    setFailed(false)
    try {
      const r = await searchCategory(q, category, 0)
      if (g !== gen.current) return
      setItems(r.results)
      setNext(r.hasMore ? r.nextOffset : null)
    } catch (e) {
      if (g !== gen.current) return
      if (axios.isAxiosError(e) && e.response?.status === 404) {
        // Servidor anterior a 1.4.2: lo que trae la búsqueda general
        try {
          const d = await searchAll(q)
          if (g === gen.current) setItems(d[category])
        } catch (e2) {
          if (g === gen.current) setError(getErrorMessage(e2))
        }
      } else {
        setError(getErrorMessage(e))
      }
    } finally {
      if (g === gen.current) setLoading(false)
    }
  }, [q, category])

  useEffect(() => {
    if (!cached) void load()
  }, [load, cached])

  useEffect(() => {
    if (!loading) {
      categoryCache.set(cacheKey, { at: Date.now(), items, next })
      if (categoryCache.size > 30) categoryCache.delete(categoryCache.keys().next().value as string)
    }
  }, [cacheKey, items, next, loading])

  const loadMore = async () => {
    if (next === null || loadingMore) return
    const g = gen.current
    setLoadingMore(true)
    setFailed(false)
    try {
      const r = await searchCategory(q, category, next)
      if (g !== gen.current) return
      setItems((prev) => {
        const seen = new Set(prev.map(itemKey))
        return [...prev, ...r.results.filter((x) => !seen.has(itemKey(x)))]
      })
      setNext(r.hasMore ? r.nextOffset : null)
    } catch {
      if (g === gen.current) setFailed(true) // sin reintento automático: queda el botón
    } finally {
      if (g === gen.current) setLoadingMore(false)
    }
  }

  useEffect(() => {
    const el = sentinel.current
    if (!el || next === null || failed || loading) return
    const io = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) void loadMore() }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  })

  if (loading) return category === 'songs' || category === 'videos' || category === 'episodes' ? <SkeletonRows count={8} /> : <SkeletonCards count={10} />
  if (error) return <ErrorBox onRetry={load}>{error}</ErrorBox>
  if (items.length === 0) return <EmptyState icon={<SearchIcon />} title={category === 'songs' ? t('noSongs') : t('nothingInCategory')} />

  return (
    <div>
      {category === 'songs' || category === 'videos' || category === 'episodes'
        ? <SongList songs={items as Song[]} showAlbum={category === 'songs'} contextLabel={t(`filter.${category}`)} />
        : <CardGrid>{(items as CardItem[]).map((item) => cardFor(category, item, t))}</CardGrid>}
      <div ref={sentinel} className="flex flex-col items-center gap-2 py-6">
        {loadingMore && <Spinner />}
        {failed && <p className="text-sm text-danger" role="alert">{t('loadMoreFailed')}</p>}
        {next !== null && !loadingMore && <button type="button" className="btn btn-secondary" onClick={() => void loadMore()}>{t('loadMore')}</button>}
      </div>
    </div>
  )
}

export function SearchView() {
  const [params, setParams] = useSearchParams()
  const go = useTransitionNavigate()
  const { t } = useTranslation('search')
  const q = (params.get('q') || '').trim()
  useDocumentTitle(q ? t('resultsFor', { q }) : t('title'))
  const filter = (FILTERS.find((f) => f.id === params.get('type'))?.id ?? 'all') as FilterId
  const explore = useAsync(getExplore, [], { enabled: !q })
  const recent = getRecent()

  useEffect(() => {
    if (q) pushRecent(q)
  }, [q])

  // Los chips cambian el filtro en el sitio; «Ver todo» entra un nivel (Atrás vuelve a «Todo»)
  const setFilter = (id: FilterId, push = false) => {
    const next = new URLSearchParams(params)
    if (id === 'all') next.delete('type')
    else next.set('type', id)
    setParams(next, { replace: !push })
  }

  return (
    <div>
      <PageTitle>{q ? <>{t('resultsForPrefix')} <span className="text-gradient">"{q}"</span></> : t('title')}</PageTitle>
      <div className="mb-5 max-w-2xl"><SearchBox autoFocus={!q} /></div>
      {q ? (
        <>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-4 -mx-1 px-1" role="toolbar" aria-label={t('filterResults')}>
            {FILTERS.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{t(`filter.${f.id}`)}</button>
            ))}
          </div>
          {filter === 'all' ? <Results q={q} onFilter={(id) => setFilter(id, true)} /> : <CategoryResults key={`${q}|${filter}`} q={q} category={filter} />}
        </>
      ) : (
        <>
          {recent.length > 0 && (
            <Section title={t('recentSearches')} action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { localStorage.removeItem(RECENT_KEY); setParams(new URLSearchParams()) }}><X className="size-4" aria-hidden /> {t('clear')}</button>}>
              <div className="flex flex-wrap gap-2">
                {recent.map((r) => <button key={r} type="button" className="chip" onClick={() => go(`/search?q=${encodeURIComponent(r)}`)}>{r}</button>)}
              </div>
            </Section>
          )}
          <Section title={t('browseMoods')}>
            {explore.loading ? <SkeletonCards count={10} /> : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 stagger">
                {[...(explore.data?.moods ?? []), ...(explore.data?.genres ?? [])].slice(0, 30).map((m, i) => (
                  <TLink key={m.params} to={`/mood/${encodeURIComponent(m.params)}?title=${encodeURIComponent(m.title)}`} style={{ ['--i' as string]: i, background: `linear-gradient(135deg, oklch(55% 0.16 ${(i * 47) % 360}), oklch(40% 0.12 ${(i * 47 + 40) % 360}))` }} className="relative overflow-hidden h-24 rounded-2xl p-4 font-display font-bold text-white text-lg shadow-soft transition-[scale] hover:scale-[1.02]">
                    {m.title}
                  </TLink>
                ))}
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  )
}
