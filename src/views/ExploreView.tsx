import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Compass, Play, TrendingDown, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MoodSection, getCharts, getExplore, getMoodPage, hiResThumb, normalizePlaylistId } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useAsync } from '../ui/useAsync'
import { EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonRows } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { CardDuration, CardGrid, CardRow, CardRowItem, MediaCard, SongList } from '../components/music'
import { useDocumentTitle } from '../ui/useDocumentTitle'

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
  const { t } = useTranslation('explore')
  const [country, setCountry] = useState<string>(() => localStorage.getItem(COUNTRY_KEY) || '')
  const charts = useAsync(() => getCharts(country || undefined), [country], { cacheKey: `charts:${country}` })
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
      title={t('charts')}
      action={
        data?.countries?.length ? (
          <div>
            <label htmlFor="charts-country" className="sr-only">{t('country')}</label>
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
              <h3 className="font-display font-bold text-lg mb-3">{t('topSongs')}</h3>
              <SongList songs={data.songs.slice(0, 20)} showIndex showAlbum contextLabel={t('topSongs')} />
            </div>
          )}
          {data.videos.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">{t('topVideos')}</h3>
              <SongList songs={data.videos.slice(0, 10)} showIndex contextLabel={t('topVideos')} />
            </div>
          )}
          {data.playlists.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-lg mb-3">{t('playlists')}</h3>
              <CardRow label={t('charts')}>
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
              <h3 className="font-display font-bold text-lg mb-3">{t('topArtists')}</h3>
              <ol className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2 stagger">
                {data.artists.slice(0, 18).map((a, i) => (
                  <li key={a.artistId} style={{ ['--i' as string]: i }}>
                    <TLink to={`/artist/${encodeURIComponent(a.artistId)}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface2/80">
                      <span className="w-6 text-center text-sm font-bold tabular-nums text-muted">{a.rank ?? i + 1}</span>
                      <img src={hiResThumb(a.thumbnail, 120) ?? ''} alt="" width={48} height={48} loading="lazy" className="size-12 rounded-full object-cover bg-surface2" referrerPolicy="no-referrer" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{a.name}</span>
                        {a.subscribers && <span className="block text-xs text-muted">{t('subscribers', { value: a.subscribers })}</span>}
                      </span>
                      {a.trend === 'up' && <TrendingUp className="size-4 text-success" aria-label={t('trendUp')} />}
                      {a.trend === 'down' && <TrendingDown className="size-4 text-danger" aria-label={t('trendDown')} />}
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
  const { t } = useTranslation('explore')
  useDocumentTitle(t('title'))
  const explore = useAsync(getExplore, [], { cacheKey: 'explore' })
  const d = explore.data
  const player = usePlayer()
  return (
    <div>
      <PageTitle eyebrow={t('eyebrow')}>{t('title')}</PageTitle>
      {explore.error && <ErrorBox onRetry={explore.reload}>{explore.error}</ErrorBox>}
      {explore.loading && !d && <SkeletonCards count={10} />}
      {d && (
        <>
          {d.newReleases.length > 0 && (
            <Section title={t('newReleases')}>
              <CardRow label={t('newReleases')}>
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
              title={t('trending')}
              action={d.trendingPlaylistId ? <TLink to={`/playlist/${encodeURIComponent(normalizePlaylistId(d.trendingPlaylistId))}`} className="btn btn-ghost btn-sm">{t('seePlaylist')}</TLink> : undefined}
            >
              <SongList songs={d.trending.slice(0, 10)} showIndex contextLabel={t('trending')} />
            </Section>
          )}
          {d.moods.length > 0 && <Section title={t('moodsTitle')}><MoodChips items={d.moods} label={t('moods')} /></Section>}
          {d.genres.length > 0 && <Section title={t('genres')}><MoodChips items={d.genres} label={t('genres')} /></Section>}
          {d.newVideos.length > 0 && (
            <Section title={t('newVideos')}>
              <CardRow label={t('newVideos')}>
                {d.newVideos.map((v, i) => (
                  <CardRowItem key={v.videoId} index={i}>
                    <MediaCard to="#" title={v.title} subtitle={v.artist} song={v} image={hiResThumb(v.thumbnail, 300)} corner={<CardDuration song={v} />} onPlay={() => player.playSongs(d.newVideos, i)} />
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

const MOOD_SONGS_PREVIEW = 5

function MoodSectionView({ section, index }: { section: MoodSection; index: number }) {
  const { t } = useTranslation('explore')
  const player = usePlayer()
  const [all, setAll] = useState(false)
  const title = section.title || t('playlists')
  const count = section.items.length
  const toggle = count > (section.kind === 'songs' ? MOOD_SONGS_PREVIEW : 6) && (
    <button type="button" className="btn btn-ghost btn-sm" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('showLess') : t('seeAll', { count })}</button>
  )
  if (section.kind === 'songs') {
    return (
      <Section title={title} action={<div className="flex gap-1">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => player.playSongs(section.items, 0)}><Play className="size-4 fill-current" aria-hidden /> {t('playAll')}</button>
        {toggle}
      </div>}>
        <SongList songs={all ? section.items : section.items.slice(0, MOOD_SONGS_PREVIEW)} showIndex contextLabel={title} />
      </Section>
    )
  }
  const cards = section.kind === 'playlists'
    ? section.items.map((p, i) => ({ key: p.playlistId, node: <MediaCard to={`/playlist/${encodeURIComponent(normalizePlaylistId(p.playlistId))}`} title={p.title} subtitle={p.author ?? p.description ?? ''} image={hiResThumb(p.thumbnail, 300)} priority={index === 0 && i < 2} /> }))
    : section.kind === 'albums'
      ? section.items.map((r) => ({ key: r.albumId, node: <MediaCard to={`/album/${encodeURIComponent(r.albumId)}`} title={r.title} subtitle={[r.type, r.artist].filter(Boolean).join(' · ')} image={hiResThumb(r.thumbnail, 300)} /> }))
      : section.items.map((a) => ({ key: a.artistId, node: <MediaCard round to={`/artist/${encodeURIComponent(a.artistId)}`} title={a.name} subtitle={a.subscribers ? t('subscribers', { value: a.subscribers }) : ''} image={hiResThumb(a.thumbnail, 300)} /> }))
  // Una sola sección (servidores antiguos o páginas con una lista): en rejilla, como antes
  const grid = all || !section.title
  return (
    <Section title={title} action={section.title ? toggle : undefined}>
      {grid ? (
        <CardGrid>{cards.map((c, i) => <div key={c.key} style={{ ['--i' as string]: i }}>{c.node}</div>)}</CardGrid>
      ) : (
        <CardRow label={title}>{cards.map((c, i) => <CardRowItem key={c.key} index={i}>{c.node}</CardRowItem>)}</CardRow>
      )}
    </Section>
  )
}

export function MoodView() {
  const { params = '' } = useParams<{ params: string }>()
  const [search] = useSearchParams()
  const { t } = useTranslation('explore')
  const title = search.get('title') || t('playlists')
  useDocumentTitle(title)
  const res = useAsync(() => getMoodPage(params), [params], { cacheKey: `mood2:${params}` })
  return (
    <div>
      <PageTitle eyebrow={t('title')}>{title}</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonCards count={10} /> : res.data && res.data.length === 0 ? (
        <EmptyState icon={<Compass />} title={t('noPlaylists')} />
      ) : (
        (res.data ?? []).map((s, i) => <MoodSectionView key={`${s.kind}-${s.title}-${i}`} section={s} index={i} />)
      )}
    </div>
  )
}
