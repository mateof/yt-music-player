import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Compass, TrendingDown, TrendingUp } from 'lucide-react'
import { getCharts, getExplore, getMoodPlaylists, hiResThumb, normalizePlaylistId } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useAsync } from '../ui/useAsync'
import { EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonRows } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { CardGrid, CardRow, CardRowItem, MediaCard, SongList } from '../components/music'

const COUNTRY_KEY = 'yt-music-charts-country'

function MoodChips({ items, label }: { items: Array<{ title: string; params: string }>; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="list" aria-label={label}>
      {items.map((m) => (
        <TLink key={m.params} role="listitem" to={`/mood/${encodeURIComponent(m.params)}?title=${encodeURIComponent(m.title)}`} className="chip">{m.title}</TLink>
      ))}
    </div>
  )
}

function Charts() {
  const [country, setCountry] = useState<string>(() => localStorage.getItem(COUNTRY_KEY) || '')
  const charts = useAsync(() => getCharts(country || undefined), [country])
  const data = charts.data

  const changeCountry = (c: string) => {
    setCountry(c)
    try {
      localStorage.setItem(COUNTRY_KEY, c)
    } catch {
      // ignorar
    }
  }

  return (
    <Section
      title="Listas de éxitos"
      action={
        data?.countries?.length ? (
          <div>
            <label htmlFor="charts-country" className="sr-only">País</label>
            <select id="charts-country" className="input h-9 w-auto rounded-full text-sm" value={country || data.country} onChange={(e) => changeCountry(e.target.value)}>
              {data.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
        ) : undefined
      }
    >
      {charts.error && <ErrorBox onRetry={charts.reload}>{charts.error}</ErrorBox>}
      {charts.loading && !data && <SkeletonRows count={6} />}
      {data && (
        <div className="space-y-10">
          {data.songs.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">Top canciones</h3>
              <SongList songs={data.songs.slice(0, 20)} showIndex showAlbum contextLabel="Top canciones" />
            </div>
          )}
          {data.videos.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">Top vídeos</h3>
              <SongList songs={data.videos.slice(0, 10)} showIndex contextLabel="Top vídeos" />
            </div>
          )}
          {data.playlists.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">Listas</h3>
              <CardRow label="Listas de éxitos">
                {data.playlists.map((p, i) => (
                  <CardRowItem key={p.playlistId} index={i}>
                    <MediaCard to={`/playlist/${encodeURIComponent(normalizePlaylistId(p.playlistId))}`} title={p.title} subtitle={p.author ?? p.description ?? ''} image={hiResThumb(p.thumbnail, 300)} />
                  </CardRowItem>
                ))}
              </CardRow>
            </div>
          )}
          {data.artists.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">Top artistas</h3>
              <ol className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2 stagger">
                {data.artists.slice(0, 18).map((a, i) => (
                  <li key={a.artistId} style={{ ['--i' as string]: i }}>
                    <TLink to={`/artist/${encodeURIComponent(a.artistId)}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface2/80">
                      <span className="w-6 text-center text-sm font-bold tabular-nums text-muted">{a.rank ?? i + 1}</span>
                      <img src={hiResThumb(a.thumbnail, 120) ?? ''} alt="" width={48} height={48} loading="lazy" className="size-12 rounded-full object-cover bg-surface2" referrerPolicy="no-referrer" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{a.name}</span>
                        {a.subscribers && <span className="block text-xs text-muted">{a.subscribers} suscriptores</span>}
                      </span>
                      {a.trend === 'up' && <TrendingUp className="size-4 text-success" aria-label="Sube" />}
                      {a.trend === 'down' && <TrendingDown className="size-4 text-danger" aria-label="Baja" />}
                    </TLink>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </Section>
  )
}

export function ExploreView() {
  const explore = useAsync(getExplore, [])
  const d = explore.data
  const player = usePlayer()
  return (
    <div>
      <PageTitle eyebrow="Descubrir">Explorar</PageTitle>
      {explore.error && <ErrorBox onRetry={explore.reload}>{explore.error}</ErrorBox>}
      {explore.loading && !d && <SkeletonCards count={10} />}
      {d && (
        <>
          {d.newReleases.length > 0 && (
            <Section title="Novedades">
              <CardRow label="Novedades">
                {d.newReleases.map((r, i) => (
                  <CardRowItem key={r.albumId} index={i}>
                    <MediaCard to={`/album/${encodeURIComponent(r.albumId)}`} title={r.title} subtitle={[r.type, r.artist].filter(Boolean).join(' · ')} image={hiResThumb(r.thumbnail, 300)} priority={i < 2} />
                  </CardRowItem>
                ))}
              </CardRow>
            </Section>
          )}
          {d.trending.length > 0 && (
            <Section
              title="Tendencias"
              action={d.trendingPlaylistId ? <TLink to={`/playlist/${encodeURIComponent(normalizePlaylistId(d.trendingPlaylistId))}`} className="btn btn-ghost btn-sm">Ver lista</TLink> : undefined}
            >
              <SongList songs={d.trending.slice(0, 10)} showIndex contextLabel="Tendencias" />
            </Section>
          )}
          {d.moods.length > 0 && <Section title="Estados de ánimo y momentos"><MoodChips items={d.moods} label="Estados de ánimo" /></Section>}
          {d.genres.length > 0 && <Section title="Géneros"><MoodChips items={d.genres} label="Géneros" /></Section>}
          {d.newVideos.length > 0 && (
            <Section title="Vídeos nuevos">
              <CardRow label="Vídeos nuevos">
                {d.newVideos.map((v, i) => (
                  <CardRowItem key={v.videoId} index={i}>
                    <MediaCard to="#" title={v.title} subtitle={v.artist} image={hiResThumb(v.thumbnail, 300)} onPlay={() => player.playSongs(d.newVideos, i)} />
                  </CardRowItem>
                ))}
              </CardRow>
            </Section>
          )}
        </>
      )}
      <Charts />
    </div>
  )
}

export function MoodView() {
  const { params = '' } = useParams<{ params: string }>()
  const [search] = useSearchParams()
  const title = search.get('title') || 'Playlists'
  const res = useAsync(() => getMoodPlaylists(params), [params])
  return (
    <div>
      <PageTitle eyebrow="Explorar">{title}</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonCards count={10} /> : res.data && res.data.length === 0 ? (
        <EmptyState icon={<Compass />} title="Sin playlists" />
      ) : (
        <CardGrid>
          {(res.data ?? []).map((p, i) => (
            <div key={p.playlistId} style={{ ['--i' as string]: i }}>
              <MediaCard to={`/playlist/${encodeURIComponent(normalizePlaylistId(p.playlistId))}`} title={p.title} subtitle={p.author ?? p.description ?? ''} image={hiResThumb(p.thumbnail, 300)} priority={i < 2} />
            </div>
          ))}
        </CardGrid>
      )}
    </div>
  )
}
