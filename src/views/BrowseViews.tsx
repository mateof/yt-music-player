import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Heart, History, Library, ListMusic, Play, Plus, Radio, RefreshCw, Shuffle, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  AlbumSummary, Privacy, Song, clearHistory, createPlaylist, getAlbum, getArtist, getArtistReleases, getErrorMessage, getPlaylistDetail, getHistory, getYtHistory, hiResThumb,
  formatTime, timeAgo,
} from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useApp } from '../context/AppContext'
import { useAsync } from '../ui/useAsync'
import { useLibraryPlaylists } from '../features/playlists/libraryPlaylists'
import { Cover, Dialog, EmptyState, ErrorBox, PageTitle, Section, SkeletonCards, SkeletonHero, SkeletonRows, Spinner } from '../ui/primitives'
import { useSwipe } from '../ui/useSwipe'
import { TLink, useTransitionNavigate } from '../ui/navigation'
import { toast } from '../ui/toast'
import { CardGrid, CardRow, CardRowItem, MediaCard, SongList, SongRow, totalDuration } from '../components/music'
import { SubscribeButton } from '../features/channels/SubscribeButton'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { artistByNameHref } from '../features/artist/artistLinks'
import { ExternalLinks, discogsUrl, wikipediaUrl } from '../features/info/externalLinks'

// ================= Álbum =================

export function AlbumView() {
  const { albumId = '' } = useParams<{ albumId: string }>()
  const res = useAsync(() => getAlbum(albumId), [albumId], { cacheKey: `album:${albumId}` })
  const player = usePlayer()
  const { t } = useTranslation('browse')
  useDocumentTitle(res.data?.title)
  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (res.loading || !res.data) return <><SkeletonHero /><SkeletonRows count={10} /></>
  const a = res.data
  const dur = totalDuration(a.tracks)
  return (
    <div>
      <header className="flex flex-col sm:flex-row gap-6 items-center sm:items-end text-center sm:text-left mb-8">
        <Cover src={hiResThumb(a.thumbnail, 480)} size={240} priority rounded="rounded-3xl" className="size-48 sm:size-56 shadow-lift" />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t('album')}{a.year && ` · ${a.year}`}</p>
          <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold mt-1 outline-none">{a.title}</h1>
          <p className="text-sm text-muted mt-2">
            {(a.artists?.length ? a.artists : [{ name: a.artist, id: null }]).map((ar, i) => (
              <span key={`${ar.name}-${i}`}>{i > 0 && ', '}{ar.name ? <TLink to={ar.id ? `/artist/${encodeURIComponent(ar.id)}` : artistByNameHref(ar.name)} className="font-semibold text-fg hover:underline">{ar.name}</TLink> : null}</span>
            ))}
            {' · '}{t('songs', { count: a.trackCount })}{dur > 0 && ` · ${formatTime(dur)}`}
          </p>
          <div className="flex flex-wrap gap-2 mt-5 justify-center sm:justify-start">
            <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playSongs(a.tracks, 0)}><Play className="size-5 fill-current" aria-hidden /> {t('play')}</button>
            <button type="button" className="btn btn-secondary h-12" onClick={() => { if (!player.queue.shuffle) player.toggleShuffle(); player.playSongs(a.tracks, Math.floor(Math.random() * a.tracks.length)) }}><Shuffle className="size-4" aria-hidden /> {t('shuffle')}</button>
            <button type="button" className="btn btn-ghost h-12" onClick={() => { player.addSongsToQueue(a.tracks); toast(t('albumQueued')) }}><ListMusic className="size-4" aria-hidden /> {t('toQueue')}</button>
          </div>
        </div>
      </header>
      <AlbumAbout title={a.title} artist={a.artist} description={a.description} />
      <SongList songs={a.tracks} showIndex showYear={false} contextLabel={t('songsOf', { title: a.title })} />
    </div>
  )
}

/** Descripción del disco (la de YouTube Music, normalmente de Wikipedia) y enlaces para saber más. */
function AlbumAbout({ title, artist, description }: { title: string; artist: string; description?: string | null }) {
  const { t } = useTranslation('browse')
  const [open, setOpen] = useState(false)
  const text = description?.trim() ?? ''
  const long = text.length > 280 || text.split(/\r?\n/).length > 3
  const links = [
    { name: 'Wikipedia', href: wikipediaUrl(`${title} ${artist}`) },
    { name: 'Discogs', href: discogsUrl(`${artist} ${title}`) },
  ]
  return (
    <section aria-label={t('aboutAlbum')} className="mb-6 max-w-3xl">
      {text && (
        <>
          <p id="album-about" className={`text-sm text-muted whitespace-pre-line ${open ? '' : 'line-clamp-3'}`}>{text}</p>
          {long && (
            <button type="button" className="mt-1 text-xs font-semibold text-fg hover:underline" aria-expanded={open} aria-controls="album-about" onClick={() => setOpen(!open)}>
              {open ? t('readLess') : t('readMore')}
            </button>
          )}
        </>
      )}
      <div className={`flex flex-wrap items-center gap-2 ${text ? 'mt-3' : ''}`}>
        <span className="text-xs text-subtle">{t('learnMoreAlbum')}</span>
        <ExternalLinks links={links} label={t('learnMoreAlbum')} />
      </div>
    </section>
  )
}

// ================= Artista =================

export function ArtistView() {
  const { artistId = '' } = useParams<{ artistId: string }>()
  const res = useAsync(() => getArtist(artistId), [artistId], { cacheKey: `artist:${artistId}` })
  const player = usePlayer()
  const { t } = useTranslation('browse')
  useDocumentTitle(res.data?.name)
  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (res.loading || !res.data) return <><SkeletonHero /><SkeletonRows count={5} /><SkeletonCards count={5} /></>
  const a = res.data
  const img = hiResThumb(a.thumbnail, 720)
  const base = `/artist/${encodeURIComponent(artistId)}`
  return (
    <div>
      <header className="relative -mx-4 sm:-mx-6 -mt-4 mb-8 overflow-hidden">
        {img && <img src={img} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-50 scale-110 blur-sm" referrerPolicy="no-referrer" />}
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/70 to-transparent" aria-hidden />
        <div className="relative px-4 sm:px-6 pt-20 pb-6 flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <Cover src={hiResThumb(a.thumbnail, 400)} size={200} priority rounded="rounded-full" className="size-40 sm:size-48 shadow-lift ring-4 ring-bg/60" />
          <div className="text-center sm:text-left min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t('artist')}</p>
            <h1 id="main-heading" tabIndex={-1} className="text-4xl sm:text-6xl font-extrabold mt-1 outline-none">{a.name}</h1>
            <div className="flex flex-wrap gap-2 mt-5 justify-center sm:justify-start">
              {a.songs.length > 0 && <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playSongs(a.songs, 0)}><Play className="size-5 fill-current" aria-hidden /> {t('play')}</button>}
              {a.songs[0] && <button type="button" className="btn btn-secondary h-12" onClick={() => player.startRadio(a.songs[0])}><Radio className="size-4" aria-hidden /> {t('radio')}</button>}
              <SubscribeButton channelId={a.artistId} name={a.name} />
            </div>
          </div>
        </div>
      </header>
      {a.songs.length > 0 && <Section title={t('popularSongs')} action={a.songsPlaylistId ? <SeeAll to={`${base}/songs`} label={t('seeAllOf', { what: t('popularSongs') })} /> : undefined}><SongList songs={a.songs} showIndex showAlbum contextLabel={t('popularSongs')} /></Section>}
      {a.albums.length > 0 && (
        <Section title={t('albums')} action={a.albumsMore ? <SeeAll to={`${base}/albums`} label={t('seeAllOf', { what: t('albums') })} /> : undefined}>
          <CardRow label={t('albums')}>
            {a.albums.map((al, i) => <CardRowItem key={al.albumId} index={i}><MediaCard to={`/album/${encodeURIComponent(al.albumId)}`} title={al.title} subtitle={[al.type, al.year].filter(Boolean).join(' · ')} image={hiResThumb(al.thumbnail, 300)} /></CardRowItem>)}
          </CardRow>
        </Section>
      )}
      {a.singles.length > 0 && (
        <Section title={t('singlesEps')} action={a.singlesMore ? <SeeAll to={`${base}/singles`} label={t('seeAllOf', { what: t('singlesEps') })} /> : undefined}>
          <CardRow label={t('singles')}>
            {a.singles.map((al, i) => <CardRowItem key={al.albumId} index={i}><MediaCard to={`/album/${encodeURIComponent(al.albumId)}`} title={al.title} subtitle={al.year ?? ''} image={hiResThumb(al.thumbnail, 300)} /></CardRowItem>)}
          </CardRow>
        </Section>
      )}
      {a.description && <Section title={t('about')}><p className="text-sm text-muted max-w-3xl whitespace-pre-line">{a.description}</p></Section>}
    </div>
  )
}

function SeeAll({ to, label }: { to: string; label: string }) {
  const { t } = useTranslation('browse')
  return <TLink to={to} className="btn btn-ghost btn-sm shrink-0" aria-label={label}>{t('seeAll')}</TLink>
}

type ArtistSection = 'songs' | 'albums' | 'singles'

/** «Ver todo» de una sección del artista: todas sus canciones, álbumes o sencillos y EP. */
export function ArtistAllView() {
  const { artistId = '', section: rawSection } = useParams<{ artistId: string; section: string }>()
  const section: ArtistSection = rawSection === 'albums' || rawSection === 'singles' ? rawSection : 'songs'
  const { t } = useTranslation('browse')
  const player = usePlayer()
  const artist = useAsync(() => getArtist(artistId), [artistId], { cacheKey: `artist:${artistId}` })
  const playlistId = artist.data?.songsPlaylistId?.replace(/^VL/, '') ?? ''
  const res = useAsync<{ songs?: Song[]; releases?: AlbumSummary[] }>(async () => {
    if (!artist.data) return {}
    if (section === 'songs') {
      if (!playlistId) return { songs: artist.data.songs }
      return { songs: (await getPlaylistDetail(playlistId)).tracks }
    }
    const more = section === 'albums' ? artist.data.albumsMore : artist.data.singlesMore
    return { releases: more ? await getArtistReleases(artistId, section) : artist.data[section] }
  }, [artistId, section, !!artist.data], { enabled: !!artist.data, cacheKey: `artist:${artistId}:${section}` })
  const name = artist.data?.name ?? ''
  const heading = section === 'songs' ? t('songsOf', { title: name }) : `${t(section === 'albums' ? 'albums' : 'singlesEps')} · ${name}`
  useDocumentTitle(artist.data ? heading : undefined)
  const error = artist.error || res.error
  const reload = artist.error ? artist.reload : res.reload
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>
  const songs = res.data?.songs
  const releases = res.data?.releases
  return (
    <div>
      <div className="mb-6">
        {artist.data && <TLink to={`/artist/${encodeURIComponent(artistId)}`} className="text-xs font-semibold uppercase tracking-[0.14em] text-accent hover:underline">{name}</TLink>}
        <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-4xl font-extrabold mt-1 outline-none">{artist.data ? heading : '\u00a0'}</h1>
        {songs && songs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <button type="button" className="btn btn-primary" onClick={() => player.playSongs(songs, 0)}><Play className="size-4 fill-current" aria-hidden /> {t('play')}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { if (!player.queue.shuffle) player.toggleShuffle(); player.playSongs(songs, Math.floor(Math.random() * songs.length)) }}><Shuffle className="size-4" aria-hidden /> {t('shuffle')}</button>
            <span className="text-sm text-muted">{t('songs', { count: songs.length })}</span>
          </div>
        )}
      </div>
      {!res.data ? (section === 'songs' ? <SkeletonRows count={10} /> : <SkeletonCards count={10} />) : songs ? (
        <SongList songs={songs} showIndex showAlbum contextLabel={heading} />
      ) : releases && releases.length > 0 ? (
        <CardGrid>
          {releases.map((al) => <MediaCard key={al.albumId} to={`/album/${encodeURIComponent(al.albumId)}`} title={al.title} subtitle={[section === 'albums' ? al.type : null, al.year].filter(Boolean).join(' · ')} image={hiResThumb(al.thumbnail, 300)} />)}
        </CardGrid>
      ) : (
        <EmptyState icon={<Library className="size-6" aria-hidden />} title={t('nothingHere')} />
      )}
    </div>
  )
}

// ================= Biblioteca =================

type LibTab = 'playlists' | 'history'

export function LibraryView() {
  const [params, setParams] = useSearchParams()
  const tab: LibTab = params.get('tab') === 'history' ? 'history' : 'playlists'
  const playlists = useLibraryPlaylists(tab === 'playlists')
  const history = useAsync(getYtHistory, [], { enabled: tab === 'history', cacheKey: 'library:history' })
  const player = usePlayer()
  const [createOpen, setCreateOpen] = useState(false)
  const { t } = useTranslation('browse')
  useDocumentTitle(t('library'))

  const setTab = (next: LibTab) => setParams(next === 'playlists' ? {} : { tab: next }, { replace: true })
  // Deslizar el contenido en horizontal cambia de pestaña
  const swipe = useSwipe<HTMLDivElement>({ onSwipeLeft: () => setTab('history'), onSwipeRight: () => setTab('playlists') })

  return (
    <div>
      <PageTitle eyebrow={t('yourMusic')} actions={<button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><Plus className="size-4" aria-hidden /> {t('newPlaylist')}</button>}>{t('library')}</PageTitle>
      <div role="tablist" aria-label={t('librarySections')} className="chip-row mb-6">
        <button type="button" role="tab" aria-selected={tab === 'playlists'} className="chip" onClick={() => setTab('playlists')}><Library className="size-4" aria-hidden /> {t('playlists')}</button>
        <button type="button" role="tab" aria-selected={tab === 'history'} className="chip" onClick={() => setTab('history')}><History className="size-4" aria-hidden /> {t('ytHistory')}</button>
        <TLink to="/recent" className="chip">{t('listenedHere')}</TLink>
        {/* Las playlists se guardan un rato: lo cambiado desde YouTube Music se trae con esto (o al recargar) */}
        {tab === 'playlists' && (
          <button type="button" className="icon-btn icon-btn-sm ml-auto" onClick={playlists.reload} disabled={playlists.refreshing} aria-label={t('refreshPlaylists')} title={t('refreshPlaylists')}>
            <RefreshCw className={`size-4 ${playlists.refreshing ? 'animate-spin' : ''}`} aria-hidden />
          </button>
        )}
      </div>

      <div ref={swipe}>
      {tab === 'playlists' && (
        <>
          {playlists.error && <ErrorBox onRetry={playlists.reload}>{playlists.error}</ErrorBox>}
          {playlists.loading ? <SkeletonCards count={10} /> : (
            <CardGrid>
              <div style={{ ['--i' as string]: 0 }}>
                <TLink to="/library/liked" className="group block">
                  <div className="relative aspect-square rounded-2xl grid place-items-center text-white cover-hover shadow-soft" style={{ background: 'var(--brand-gradient)' }}>
                    <Heart className="size-14 fill-current" aria-hidden />
                  </div>
                  <p className="mt-2.5 text-sm font-semibold truncate">{t('likedSongs')}</p>
                  <p className="text-xs text-muted">{t('autoCollection')}</p>
                </TLink>
              </div>
              {(playlists.data ?? []).filter((p) => p.playlistId !== 'LM').map((p, i) => (
                <div key={p.playlistId} style={{ ['--i' as string]: i + 1 }}>
                  {/* Las guardadas de otros se abren como playlist pública (sin editar) y muestran su autor */}
                  <MediaCard
                    to={p.owned === false ? `/playlist/${encodeURIComponent(p.playlistId)}` : `/library/playlist/${encodeURIComponent(p.playlistId)}`}
                    title={p.title}
                    subtitle={p.owned === false ? [p.author || t('savedPlaylist'), t('songs', { count: p.trackCount })].join(' · ') : t('songs', { count: p.trackCount })}
                    image={hiResThumb(p.thumbnail, 300)}
                    priority={i < 3}
                  />
                </div>
              ))}
            </CardGrid>
          )}
        </>
      )}

      {tab === 'history' && (
        <>
          {history.error && <ErrorBox onRetry={history.reload}>{history.error}</ErrorBox>}
          {history.loading ? <SkeletonRows count={10} /> : (history.data?.length ?? 0) === 0 ? (
            <EmptyState icon={<History />} title={t('noHistory')}>{t('noHistoryHint')}</EmptyState>
          ) : (
            <HistoryGroups tracks={history.data!} onPlay={(list, i) => player.playSongs(list, i)} />
          )}
        </>
      )}
      </div>

      <CreatePlaylistDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => undefined} />
    </div>
  )
}

function HistoryGroups({ tracks, onPlay }: { tracks: Array<Song & { playedAt?: string }>; onPlay: (list: Song[], i: number) => void }) {
  const { t } = useTranslation('browse')
  const groups: Array<{ label: string; items: Array<{ song: Song; idx: number }> }> = []
  tracks.forEach((s, idx) => {
    const label = s.playedAt || t('earlier')
    let g = groups.find((x) => x.label === label)
    if (!g) {
      g = { label, items: [] }
      groups.push(g)
    }
    g.items.push({ song: s, idx })
  })
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h2 className="font-display font-bold text-lg mb-2">{g.label}</h2>
          <div role="list">
            {g.items.map(({ song, idx }) => <SongRow key={`${song.videoId}-${idx}`} song={song} index={idx} onPlay={() => onPlay(tracks, idx)} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

function CreatePlaylistDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [busy, setBusy] = useState(false)
  const go = useTransitionNavigate()
  const { t } = useTranslation('browse')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await createPlaylist(title.trim(), description, privacy)
      toast(t('playlistCreated', { title: title.trim() }), 'success')
      setTitle('')
      setDescription('')
      onCreated()
      onClose()
      if (r.playlist?.playlistId) go(`/library/playlist/${encodeURIComponent(r.playlist.playlistId)}`)
    } catch (err) {
      toast(getErrorMessage(err, t('createFailed')), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title={t('newPlaylist')}>
      <form onSubmit={submit} className="space-y-4">
        <div><label htmlFor="cp-title" className="label">{t('titleLabel')}</label><input id="cp-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} autoFocus /></div>
        <div><label htmlFor="cp-desc" className="label">{t('description')}</label><textarea id="cp-desc" className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div>
          <label htmlFor="cp-priv" className="label">{t('privacy')}</label>
          <select id="cp-priv" className="input" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
            <option value="PRIVATE">{t('privacyPrivate')}</option><option value="UNLISTED">{t('privacyUnlisted')}</option><option value="PUBLIC">{t('privacyPublic')}</option>
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('create')}</button>
        </div>
      </form>
    </Dialog>
  )
}

// ================= Escuchado recientemente (historial propio en el servidor) =================

const PAGE = 50

export function RecentView() {
  const app = useApp()
  const player = usePlayer()
  const [limit, setLimit] = useState(PAGE)
  const res = useAsync(() => getHistory(limit, 0), [limit, app.backendUrl])
  const [confirm, setConfirm] = useState(false)
  const { t } = useTranslation('browse')
  useDocumentTitle(t('recent'))
  const items = res.data?.items ?? []
  const songs: Song[] = items.filter((h) => h.source !== 'local' && !h.videoId.startsWith('local:')).map((h) => ({
    videoId: h.videoId, title: h.title, artist: h.artist, thumbnail: h.thumbnail ?? null, duration: null, durationSeconds: h.durationSeconds ?? 0,
    album: h.album ? { name: h.album, id: null } : null,
  }))

  return (
    <div>
      <PageTitle
        eyebrow={t('allDevices')}
        subtitle={t('savedOnServer')}
        actions={items.length > 0 ? <button type="button" className="btn btn-ghost" onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /> {t('clearHistory')}</button> : undefined}
      >
        {t('recent')}
      </PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading && !items.length ? <SkeletonRows count={10} /> : items.length === 0 ? (
        <EmptyState icon={<History />} title={t('nothingYet')}>{t('nothingYetHint')}</EmptyState>
      ) : (
        <div role="list" aria-label={t('history')}>
          {items.map((h, i) => {
            const isLocal = h.source === 'local' || h.videoId.startsWith('local:')
            const song = songs.find((s) => s.videoId === h.videoId)
            return (
              <div key={`${h.videoId}-${h.played_at}`} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  {song && !isLocal ? (
                    <SongRow song={song} index={i} onPlay={() => player.playSongs(songs, songs.indexOf(song))} trailing={<span className="hidden md:block w-32 text-right text-xs text-subtle">{timeAgo(h.played_at)}</span>} />
                  ) : (
                    <div className="flex items-center gap-3 px-2 py-1.5">
                      <Cover src={h.thumbnail} size={48} rounded="rounded-lg" className="size-12" />
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{h.title}</p><p className="truncate text-xs text-muted">{h.artist}{h.durationSeconds ? <span className="tabular-nums"> · {formatTime(h.durationSeconds)}</span> : null} · {t('localDownload')}</p></div>
                      <span className="text-xs text-subtle">{timeAgo(h.played_at)}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          {(res.data?.total ?? 0) > items.length && (
            <div className="flex justify-center py-6">
              <button type="button" className="btn btn-secondary" onClick={() => setLimit(limit + PAGE)} disabled={res.loading}>{res.loading && <Spinner className="size-4" />} {t('loadMore')}</button>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={t('clearHistoryConfirm')} confirmLabel={t('clear')} danger onConfirm={async () => {
        await clearHistory()
        res.reload()
        toast(t('historyCleared'), 'success')
      }}>
        {t('clearHistoryBody')}
      </ConfirmDialog>
    </div>
  )
}
