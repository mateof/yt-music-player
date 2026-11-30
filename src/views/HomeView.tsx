import { FolderDown, History, Play, Sparkles, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { getHistory, getHome, getLocalPlaylists, getOfflineSongs, hiResThumb, resolveBackendPath, Song } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useApp } from '../context/AppContext'
import { useAsync } from '../ui/useAsync'
import { Cover, ErrorBox, Section, SkeletonCards, SkeletonRows } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { ArtistLinks, CardDuration, CardRow, SongDuration, CardRowItem, MediaCard, SongList } from '../components/music'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { MixesShelf } from '../features/stats/MixesShelf'

function greeting(t: TFunction<'home'>): string {
  const h = new Date().getHours()
  if (h < 6) return t('greeting.night')
  if (h < 13) return t('greeting.morning')
  if (h < 21) return t('greeting.afternoon')
  return t('greeting.night')
}

export function HomeView() {
  const player = usePlayer()
  const app = useApp()
  const { t } = useTranslation('home')
  useDocumentTitle(t('title'))
  const home = useAsync(getHome, [app.backendUrl], { cacheKey: `home:${app.backendUrl}` })
  const recent = useAsync(() => getHistory(12).then((r) => r.items), [app.backendUrl])
  const local = useAsync(getLocalPlaylists, [app.backendUrl])
  const offline = getOfflineSongs()

  const songs = home.data ?? []
  const hero = songs[0]
  const recentSongs: Song[] = (recent.data ?? [])
    .filter((h) => h.source !== 'local' && h.videoId && !h.videoId.startsWith('local:'))
    .filter((h, i, arr) => arr.findIndex((x) => x.videoId === h.videoId) === i)
    .map((h) => ({ videoId: h.videoId, title: h.title, artist: h.artist, thumbnail: h.thumbnail ?? null, duration: null, durationSeconds: h.durationSeconds ?? 0, album: h.album ? { name: h.album, id: null } : null }))

  return (
    <div>
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent mb-1">{app.me?.name ? t('hello', { name: app.me.name }) : t('welcome')}</p>
        <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold outline-none">{greeting(t)}</h1>
      </div>

      {/* Destacado */}
      {home.loading && !songs.length ? (
        <div className="skeleton h-56 sm:h-64 rounded-3xl mb-10" />
      ) : hero ? (
        <section aria-label={t('featured')} className="relative overflow-hidden rounded-3xl border border-line/50 mb-10 shadow-soft">
          <img src={hiResThumb(hero.thumbnail, 720) ?? ''} alt="" className="absolute inset-0 h-full w-full object-cover blur-3xl scale-125 opacity-60 saturate-150" aria-hidden referrerPolicy="no-referrer" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/80 to-bg/20" aria-hidden />
          <div className="relative flex flex-col sm:flex-row items-start sm:items-center gap-5 sm:gap-8 p-5 sm:p-8">
            <Cover src={hiResThumb(hero.thumbnail, 480)} size={240} priority rounded="rounded-2xl" className="size-28 sm:size-44 shadow-lift" />
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent"><Sparkles className="size-4" aria-hidden /> {t('forYou')}</p>
              <h2 className="text-2xl sm:text-4xl font-extrabold mt-1 line-clamp-2">{hero.title}</h2>
              <p className="text-muted mt-1 truncate"><ArtistLinks song={hero} /><SongDuration song={hero} prefix=" · " /></p>
              <div className="flex flex-wrap gap-2 mt-4">
                <button type="button" className="btn btn-primary" onClick={() => player.playSongs(songs, 0)}><Play className="size-4 fill-current" aria-hidden /> {t('playMix')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => player.startRadio(hero)}>{t('radio')}</button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <MixesShelf />

      {recentSongs.length > 0 && (
        <Section title={<span className="inline-flex items-center gap-2"><History className="size-5 text-accent" aria-hidden /> {t('continueListening')}</span>} action={<TLink to="/recent" className="btn btn-ghost btn-sm">{t('seeAll')}</TLink>}>
          <CardRow label={t('recentlyPlayed')}>
            {recentSongs.map((s, i) => (
              <CardRowItem key={s.videoId} index={i}>
                <MediaCard to={s.album?.id ? `/album/${encodeURIComponent(s.album.id)}` : '/recent'} title={s.title} subtitle={s.artist} song={s} image={hiResThumb(s.thumbnail, 300)} corner={<CardDuration song={s} />} onPlay={() => player.playSongs(recentSongs, i)} />
              </CardRowItem>
            ))}
          </CardRow>
        </Section>
      )}

      <Section title={t('recommendations')}>
        {home.error ? <ErrorBox onRetry={home.reload}>{home.error}</ErrorBox> : home.loading && !songs.length ? <SkeletonRows count={8} /> : <SongList songs={songs} contextLabel={t('recommendations')} />}
      </Section>

      {(local.data?.length ?? 0) > 0 && (
        <Section title={<span className="inline-flex items-center gap-2"><FolderDown className="size-5 text-accent" aria-hidden /> {t('onYourServer')}</span>} action={<TLink to="/local" className="btn btn-ghost btn-sm">{t('seeAll')}</TLink>}>
          {local.loading ? <SkeletonCards count={5} /> : (
            <CardRow label={t('serverDownloads')}>
              {local.data!.slice(0, 12).map((pl, i) => (
                <CardRowItem key={pl.name} index={i}>
                  <MediaCard to={`/local/${encodeURIComponent(pl.name)}`} title={pl.name} subtitle={`${t('tracks', { count: pl.trackCount })} · ${pl.totalSizeFormatted}`} image={resolveBackendPath(pl.cover)} icon={<FolderDown className="size-1/3" />} />
                </CardRowItem>
              ))}
            </CardRow>
          )}
        </Section>
      )}

      {offline.length > 0 && (
        <Section title={<span className="inline-flex items-center gap-2"><WifiOff className="size-5 text-accent" aria-hidden /> {t('offline')}</span>} action={<TLink to="/offline" className="btn btn-ghost btn-sm">{t('seeAll')}</TLink>}>
          <CardRow label={t('savedOffline')}>
            {offline.slice(0, 12).map((o, i) => (
              <CardRowItem key={o.song.videoId} index={i}>
                <MediaCard to="/offline" title={o.song.title} subtitle={o.song.artist} song={o.song} image={hiResThumb(o.song.thumbnail, 300)} corner={<CardDuration song={o.song} />} onPlay={() => player.playSongs(offline.map((x) => x.song), i)} />
              </CardRowItem>
            ))}
          </CardRow>
        </Section>
      )}
    </div>
  )
}
