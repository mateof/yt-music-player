import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Play, Search as SearchIcon, X } from 'lucide-react'
import { SearchAll, SearchItem, getExplore, hiResThumb, normalizePlaylistId, searchAll } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useAsync } from '../ui/useAsync'
import { Cover, EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonRows } from '../ui/primitives'
import { TLink, useTransitionNavigate } from '../ui/navigation'
import { CardGrid, CardRow, CardRowItem, MediaCard, SongList } from '../components/music'
import { SearchBox } from '../components/shell/SearchBox'

const FILTERS = [
  { id: 'all', label: 'Todo' },
  { id: 'songs', label: 'Canciones' },
  { id: 'videos', label: 'Vídeos' },
  { id: 'albums', label: 'Álbumes' },
  { id: 'artists', label: 'Artistas' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'podcasts', label: 'Podcasts' },
  { id: 'episodes', label: 'Episodios' },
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
  const isSong = item.resultType === 'song' || item.resultType === 'video' || item.resultType === 'episode'
  const title = 'title' in item ? item.title : item.name
  const subtitle = item.resultType === 'artist' ? `Artista${item.subscribers ? ` · ${item.subscribers}` : ''}` : item.resultType === 'album' ? `Álbum · ${item.artist ?? ''}` : item.resultType === 'playlist' ? `Playlist · ${item.author ?? ''}` : item.resultType === 'podcast' ? 'Podcast' : 'artist' in item ? item.artist : ''
  const body = (
    <>
      <Cover src={hiResThumb(item.thumbnail, 320)} size={160} priority rounded={item.resultType === 'artist' ? 'rounded-full' : 'rounded-2xl'} className="size-28 shadow-lift" />
      <div className="min-w-0 mt-4">
        <p className="text-2xl font-extrabold truncate">{title}</p>
        <p className="text-sm text-muted truncate mt-0.5 capitalize-first">{subtitle}</p>
      </div>
    </>
  )
  return (
    <div className="group relative card p-5 hover:bg-surface2/80 transition-colors">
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

function Results({ q, filter }: { q: string; filter: FilterId }) {
  const res = useAsync(() => searchAll(q), [q])
  if (res.loading) return <div className="space-y-8"><SkeletonRows count={5} /><SkeletonCards count={5} /></div>
  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  const d = res.data
  if (!d) return null
  const empty = !d.top && !d.songs.length && !d.albums.length && !d.artists.length && !d.playlists.length && !d.videos.length && !d.podcasts.length && !d.episodes.length
  if (empty) return <EmptyState icon={<SearchIcon />} title={`Sin resultados para "${q}"`}>Prueba con otras palabras.</EmptyState>

  const show = (id: FilterId) => filter === 'all' || filter === id
  const limit = (n: number) => (filter === 'all' ? n : 999)

  const albums = d.albums.slice(0, limit(10)).map((a) => <MediaCard key={a.albumId} to={`/album/${encodeURIComponent(a.albumId)}`} title={a.title} subtitle={[a.type, a.year, a.artist].filter(Boolean).join(' · ')} image={hiResThumb(a.thumbnail, 300)} />)
  const artists = d.artists.slice(0, limit(10)).map((a) => <MediaCard key={a.artistId} round to={`/artist/${encodeURIComponent(a.artistId)}`} title={a.name} subtitle={a.subscribers ? `${a.subscribers} suscriptores` : 'Artista'} image={hiResThumb(a.thumbnail, 300)} />)
  const playlists = d.playlists.slice(0, limit(10)).map((p) => <MediaCard key={p.playlistId} to={`/playlist/${encodeURIComponent(normalizePlaylistId(p.playlistId))}`} title={p.title} subtitle={[p.author, p.itemCount ? `${p.itemCount} canciones` : null].filter(Boolean).join(' · ')} image={hiResThumb(p.thumbnail, 300)} />)
  const podcasts = d.podcasts.slice(0, limit(10)).map((p) => <MediaCard key={p.podcastId} to={`/podcast/${encodeURIComponent(p.podcastId)}`} title={p.title} subtitle={p.author ?? 'Podcast'} image={hiResThumb(p.thumbnail, 300)} />)
  const asGrid = (items: JSX.Element[]) => filter === 'all'
    ? <CardRow label="Resultados">{items.map((el, i) => <CardRowItem key={el.key} index={i}>{el}</CardRowItem>)}</CardRow>
    : <CardGrid>{items}</CardGrid>

  return (
    <div>
      {filter === 'all' && (d.top || d.songs.length > 0) && (
        <div className="grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-6 mb-10 items-start">
          {d.top && (
            <section aria-labelledby="top-result">
              <h2 id="top-result" className="section-title mb-4">Mejor resultado</h2>
              <TopResult item={d.top} data={d} />
            </section>
          )}
          {d.songs.length > 0 && (
            <section aria-labelledby="songs-h">
              <h2 id="songs-h" className="section-title mb-4">Canciones</h2>
              <SongList songs={d.songs.slice(0, 5)} contextLabel="Canciones" />
            </section>
          )}
        </div>
      )}
      {filter === 'songs' && <SongList songs={d.songs} showAlbum contextLabel="Canciones" />}
      {show('artists') && artists.length > 0 && <Section title="Artistas">{asGrid(artists)}</Section>}
      {show('albums') && albums.length > 0 && <Section title="Álbumes">{asGrid(albums)}</Section>}
      {show('playlists') && playlists.length > 0 && <Section title="Playlists">{asGrid(playlists)}</Section>}
      {show('videos') && d.videos.length > 0 && (
        <Section title="Vídeos">
          <SongList songs={d.videos.slice(0, limit(6))} contextLabel="Vídeos" />
        </Section>
      )}
      {show('podcasts') && podcasts.length > 0 && <Section title="Podcasts">{asGrid(podcasts)}</Section>}
      {show('episodes') && d.episodes.length > 0 && (
        <Section title="Episodios">
          <SongList songs={d.episodes.slice(0, limit(6))} contextLabel="Episodios" />
        </Section>
      )}
      {filter !== 'all' && filter !== 'songs' && ({ videos: d.videos, albums, artists, playlists, podcasts, episodes: d.episodes } as Record<string, unknown[]>)[filter]?.length === 0 && (
        <EmptyState icon={<SearchIcon />} title="Nada en esta categoría" />
      )}
      {filter === 'songs' && d.songs.length === 0 && <EmptyState icon={<SearchIcon />} title="No hay canciones" />}
    </div>
  )
}

export function SearchView() {
  const [params, setParams] = useSearchParams()
  const go = useTransitionNavigate()
  const q = (params.get('q') || '').trim()
  const filter = (FILTERS.find((f) => f.id === params.get('type'))?.id ?? 'all') as FilterId
  const explore = useAsync(getExplore, [], { enabled: !q })
  const recent = getRecent()

  useEffect(() => {
    if (q) pushRecent(q)
  }, [q])

  const setFilter = (id: FilterId) => {
    const next = new URLSearchParams(params)
    if (id === 'all') next.delete('type')
    else next.set('type', id)
    setParams(next, { replace: true })
  }

  return (
    <div>
      <PageTitle>{q ? <>Resultados para <span className="text-gradient">"{q}"</span></> : 'Buscar'}</PageTitle>
      <div className="md:hidden mb-5"><SearchBox autoFocus={!q} /></div>
      {q ? (
        <>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-4 -mx-1 px-1" role="toolbar" aria-label="Filtrar resultados">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
            ))}
          </div>
          <Results q={q} filter={filter} />
        </>
      ) : (
        <>
          {recent.length > 0 && (
            <Section title="Búsquedas recientes" action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { localStorage.removeItem(RECENT_KEY); setParams(new URLSearchParams()) }}><X className="size-4" aria-hidden /> Borrar</button>}>
              <div className="flex flex-wrap gap-2">
                {recent.map((r) => <button key={r} type="button" className="chip" onClick={() => go(`/search?q=${encodeURIComponent(r)}`)}>{r}</button>)}
              </div>
            </Section>
          )}
          <Section title="Explorar por estado de ánimo y género">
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
