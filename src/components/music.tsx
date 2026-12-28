import { ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../i18n'
import {
  AudioLines, ChevronDown, Clock, CloudOff, Download, Heart, Layers, ListEnd, ListMinus, ListPlus, ListStart, MoreHorizontal, Pause, Play, Radio, Trash2, User, Video, WifiOff,
} from 'lucide-react'
import {
  LikeStatus, Song, getDownloadUrl, getErrorMessage, getPreviewUrl, isOfflineSupported, isSongOffline, rateSong,
  removeSongOffline, saveSongOffline, triggerDownload, formatTime,
} from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { releasePreview, startPreview, togglePreview } from '../features/preview/preview'
import { quickAddToPlaylist, quickRemoveFromPlaylist, useInRecentPlaylist, useRecentPlaylist } from '../features/playlists/recentPlaylist'
import { useHold } from '../ui/useHold'
import { isLongForm } from '../player/positions'
import { ListenProgress, PlayedMenuItems } from '../features/playback/ListenProgress'
import { useProgressiveCount } from '../ui/useProgressiveCount'
import { isYouTubeId, useSongInfo, useSongStats } from '../features/playback/songStats'
import { useApp } from '../context/AppContext'
import { Cover, Menu, MenuItem, MenuSeparator } from '../ui/primitives'
import { TLink, useTransitionNavigate } from '../ui/navigation'
import { artistTargets } from '../features/artist/artistLinks'
import { GoToAlbumItem, canHaveAlbum, knownAlbum } from '../features/album/songAlbum'
import { canHaveVersions, versionsHref } from '../features/versions/versions'
import { toast } from '../ui/toast'
import { useRating } from '../features/likes/likedSongs'
import { ListenLaterMenuItem } from '../features/playback/ListenLaterButton'
import { formatDate, formatDuration, formatNumber, timeAgo } from '../i18n/format'

export function EqBars({ playing }: { playing: boolean }) {
  return (
    <span className={`eq-bars text-accent ${playing ? 'playing' : ''}`} aria-hidden>
      <span /><span /><span />
    </span>
  )
}

/** Enlaces a los artistas de una canción. */
export function ArtistLinks({ song, className = '' }: { song: Song; className?: string }) {
  // Con id cuando lo trae; si no, por nombre (se busca al pulsar). Los episodios, sin enlace
  const targets = artistTargets(song)
  if (!targets.length) return <span className={className}>{song.artist}</span>
  return (
    <span className={className}>
      {targets.map((a, i) => (
        <span key={`${a.name}-${i}`}>
          {i > 0 && ', '}
          <TLink to={a.to} className="hover:underline hover:text-fg" onClick={(e) => e.stopPropagation()}>{a.name}</TLink>
        </span>
      ))}
    </span>
  )
}

function useOffline(videoId: string): boolean {
  const [offline, setOffline] = useState(() => isSongOffline(videoId))
  useEffect(() => {
    const on = () => setOffline(isSongOffline(videoId))
    window.addEventListener('offline-changed', on)
    return () => window.removeEventListener('offline-changed', on)
  }, [videoId])
  return offline
}

/** Menú de acciones de una canción (compartido por filas, tarjetas y reproductor). */
/** Canciones con muestra: de YouTube y no episodios (son largos). */
export function canPreview(song: Song): boolean {
  return isYouTubeId(song.videoId) && song.type !== 'episode'
}

/** Mantener pulsada una canción hace sonar su muestra; al soltar, se para. */
export function useHoldPreview<T extends HTMLElement>(song: Song | undefined | null) {
  return useHold<T>(
    song && canPreview(song) ? () => startPreview({ videoId: song.videoId, title: song.title, artist: song.artist }, getPreviewUrl(song)) : null,
    releasePreview,
  )
}

export function SongActionsMenu({ song, extra, label, triggerClassName, inQueue = false }: { song: Song; extra?: (close: () => void) => ReactNode; label?: string; triggerClassName?: string; inQueue?: boolean }) {
  const artists = artistTargets(song)
  const { t } = useTranslation('music')
  const player = usePlayer()
  const app = useApp()
  const go = useTransitionNavigate()
  const offline = useOffline(song.videoId)
  const rating = useRating(song)
  const recent = useRecentPlaylist()

  const like = async (r: LikeStatus) => {
    if (!app.isAuthenticated) return app.requestLogin()
    try {
      await rateSong(song.videoId, r)
      player.setRating(song.videoId, r)
      toast(r === 'LIKE' ? t('toast.liked') : t('toast.unliked'), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('errors.rate')), 'error')
    }
  }

  const toggleOffline = async () => {
    try {
      if (offline) {
        await removeSongOffline(song.videoId)
        toast(t('toast.offlineRemoved'))
      } else {
        toast(t('toast.offlineSaving', { title: song.title }))
        await saveSongOffline(song)
        toast(t('toast.offlineSaved', { title: song.title }), 'success')
      }
    } catch (e) {
      toast(getErrorMessage(e, t('errors.offline')), 'error')
    }
  }

  return (
    <Menu trigger={<MoreHorizontal className="size-5" aria-hidden />} label={label ?? t('moreOptions')} triggerClassName={triggerClassName ?? 'icon-btn icon-btn-sm'}>
      {(close) => (
        <>
          {!inQueue && (
            <>
              <MenuItem icon={<ListStart />} onClick={() => { player.playNextSongs([song]); toast(t('toast.playNext')); close() }}>{t('menu.playNext')}</MenuItem>
              <MenuItem icon={<ListEnd />} onClick={() => { player.addSongsToQueue([song]); toast(t('toast.queued')); close() }}>{t('menu.addToQueue')}</MenuItem>
            </>
          )}
          <MenuItem icon={<Radio />} onClick={() => { close(); player.startRadio(song).catch(() => toast(t('errors.radio'), 'error')) }}>{t('menu.startRadio')}</MenuItem>
          {app.hasFeature('versions') && canHaveVersions(song) && (
            <MenuItem icon={<Layers />} onClick={() => { close(); go(versionsHref(song)) }}>{t('menu.versions')}</MenuItem>
          )}
          {/* Muestra corta sin cambiar de canción (solo canciones de YouTube; los episodios son largos) */}
          {canPreview(song) && (
            <MenuItem icon={<AudioLines />} onClick={() => { close(); togglePreview({ videoId: song.videoId, title: song.title, artist: song.artist }, getPreviewUrl(song)) }}>{t('menu.preview')}</MenuItem>
          )}
          <MenuSeparator />
          <MenuItem icon={<Heart className={rating === 'LIKE' ? 'fill-current text-accent' : ''} />} onClick={() => { close(); like(rating === 'LIKE' ? 'INDIFFERENT' : 'LIKE') }}>
            {rating === 'LIKE' ? t('menu.unlike') : t('menu.like')}
          </MenuItem>
          {recent && app.isAuthenticated ? (
            // Hace poco se añadió otra canción a «recent»: directamente ahí, o elegir otra
            <>
              <RecentPlaylistItem song={song} recent={recent} close={close} />
              <MenuItem icon={<ListPlus />} onClick={() => { close(); app.openAddToPlaylist(song) }}>{t('menu.addToOther')}</MenuItem>
            </>
          ) : (
            <MenuItem icon={<ListPlus />} onClick={() => { close(); app.openAddToPlaylist(song) }}>{t('menu.addToPlaylist')}</MenuItem>
          )}
          {artists.map((a) => (
            <MenuItem key={a.to} icon={<User />} onClick={() => { close(); go(a.to) }}>{artists.length > 1 ? t('menu.goToArtistNamed', { name: a.name }) : t('menu.goToArtist')}</MenuItem>
          ))}
          {canHaveAlbum(song) && <GoToAlbumItem videoId={isYouTubeId(song.videoId) ? song.videoId : null} known={knownAlbum(song)} albumName={song.album?.name} artist={song.artist} close={close} />}
          <MenuSeparator />
          <MenuItem icon={<Download />} onClick={() => { close(); triggerDownload(getDownloadUrl(song.videoId)); toast(t('toast.mp3')) }}>{t('menu.downloadMp3')}</MenuItem>
          {(song.type === 'video' || song.type === 'episode') && (
            <MenuItem icon={<Video />} onClick={() => { close(); triggerDownload(getDownloadUrl(song.videoId, 'video')); toast(t('toast.video')) }}>{t('menu.downloadVideo')}</MenuItem>
          )}
          {isOfflineSupported() && (
            <MenuItem icon={offline ? <CloudOff /> : <WifiOff />} onClick={() => { close(); toggleOffline() }}>
              {offline ? t('menu.removeOffline') : t('menu.saveOffline')}
            </MenuItem>
          )}
          <ListenLaterMenuItem song={song} close={close} />
          {isLongForm(song) && <PlayedMenuItems id={song.videoId} duration={song.durationSeconds} close={close} />}
          {extra?.(close)}
        </>
      )}
    </Menu>
  )
}

/** «Añadir a X» o, si la canción ya está en X, «Quitar de X» (se comprueba al abrir el menú). */
function RecentPlaylistItem({ song, recent, close }: { song: Song; recent: { playlistId: string; title: string }; close: () => void }) {
  const { t } = useTranslation('music')
  const app = useApp()
  const inside = useInRecentPlaylist(song.videoId, recent.playlistId)
  if (inside) {
    return <MenuItem icon={<ListMinus />} onClick={() => { close(); void quickRemoveFromPlaylist(song) }}>{t('menu.removeFromRecent', { title: recent.title })}</MenuItem>
  }
  return <MenuItem icon={<ListPlus />} onClick={() => { close(); void quickAddToPlaylist(song, app.openAddToPlaylist) }}>{t('menu.addToRecent', { title: recent.title })}</MenuItem>
}

interface SongRowProps {
  song: Song
  index: number
  onPlay: () => void
  showAlbum?: boolean
  showIndex?: boolean
  showCover?: boolean
  /** Año de publicación (de los créditos de la canción); en los álbumes ya está en la cabecera */
  showYear?: boolean
  extraMenu?: (close: () => void) => ReactNode
  leading?: ReactNode
  trailing?: ReactNode
}

export function SongRow({ song, index, onPlay, showAlbum = false, showIndex = false, showCover = true, showYear = true, extraMenu, leading, trailing }: SongRowProps) {
  const { t } = useTranslation('music')
  const player = usePlayer()
  const isCurrent = player.isCurrentSong(song)
  const playing = isCurrent && player.playback.isPlaying
  const longForm = isLongForm(song)
  const [expanded, setExpanded] = useState(false)
  const isEpisode = song.type === 'episode'
  const description = isEpisode ? song.description?.trim() ?? '' : ''
  // Episodios: "hace 3 días · 98 mil visualizaciones" (si el servidor da la fecha real)
  const when = song.publishedAt ? timeAgo(song.publishedAt) : song.date || null
  // Reproducciones de la comunidad: las trae la lista (álbumes, artistas, vídeos) o se piden al verse la fila
  // y la duración, que falta en algunas (episodios de la búsqueda, inicio, explorar)
  const needsStats = (!song.views && !song.viewsText) || (!song.durationSeconds && !song.duration)
  // Año: solo canciones (los vídeos y episodios no tienen créditos; los episodios ya muestran su fecha)
  const wantsYear = showYear && !isEpisode && song.type !== 'video' && !longForm
  const lazy = useSongInfo(needsStats && isYouTubeId(song.videoId) ? song.videoId : null, wantsYear && isYouTubeId(song.videoId) ? song.videoId : null)
  const year = wantsYear ? lazy.year : null
  const viewCount = song.views || lazy.views
  const seconds = song.durationSeconds || lazy.seconds || 0
  const views = viewCount
    ? t(isEpisode || song.type === 'video' ? 'views' : 'plays', { value: formatNumber(viewCount, { notation: 'compact' }) })
    : song.viewsText || null
  const durationText = song.duration || (seconds ? formatTime(seconds) : '')

  const toggle = () => {
    if (isCurrent) player.togglePlay()
    else onPlay()
  }
  const hold = useHoldPreview<HTMLDivElement>(song)

  return (
    <div
      {...hold}
      ref={lazy.ref}
      role="listitem"
      className={`group cv-row relative flex ${expanded ? 'flex-wrap' : ''} items-center gap-3 rounded-xl px-2 py-1.5 transition-colors ${isCurrent ? 'bg-accent/10' : 'hover:bg-surface2/80'}`}
      onDoubleClick={toggle}
    >
      {leading}
      {showIndex && (
        <div className="w-6 text-center text-sm tabular-nums text-subtle shrink-0">
          {isCurrent ? <EqBars playing={playing} /> : index + 1}
        </div>
      )}
      <button
        type="button"
        onClick={toggle}
        className="relative shrink-0 rounded-lg overflow-hidden"
        aria-label={playing ? t('pauseTitle', { title: song.title }) : t('playTitle', { title: song.title })}
      >
        {showCover ? (
          <Cover src={song.thumbnail} size={48} rounded="rounded-lg" className="size-12" />
        ) : (
          <div className="size-10 grid place-items-center rounded-lg bg-surface2" aria-hidden />
        )}
        <span className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity ${playing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`} aria-hidden>
          {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-semibold ${isCurrent ? 'text-accent' : 'text-fg'}`}>{song.title}</p>
        <p className="truncate text-xs text-muted">
          <ArtistLinks song={song} />
          {song.type === 'video' && <span className="badge bg-surface2 ml-2">{t('video')}</span>}
          {when && <span title={song.publishedAt ? formatDate(song.publishedAt, { dateStyle: 'full' }) : undefined}>{song.artist ? ' · ' : ''}{when}</span>}
        </p>
        {/* Duración (en móvil; en pantallas grandes va en su columna) y reproducciones, en su línea:
            tras un artista largo se cortaban */}
        {(durationText || views || year) && (
          <p className={`truncate text-[11px] leading-4 text-subtle tabular-nums ${views || year ? '' : 'sm:hidden'}`}>
            {durationText && <span className="sm:hidden">{durationText}{(views || year) && ' · '}</span>}
            {views && <span title={viewCount ? formatNumber(viewCount) : undefined}>{views}</span>}
            {year && <span title={t('releasedIn', { year })}>{views && ' · '}{year}</span>}
          </p>
        )}
        {longForm && <ListenProgress id={song.videoId} />}
      </div>
      {showAlbum && song.album && (
        <div className="hidden lg:block w-1/4 min-w-0 truncate text-xs text-muted">
          {song.album.id ? <TLink to={`/album/${encodeURIComponent(song.album.id)}`} className="hover:underline">{song.album.name}</TLink> : song.album.name}
        </div>
      )}
      <div className="hidden sm:block w-12 text-right text-xs tabular-nums text-subtle shrink-0">{durationText}</div>
      {trailing}
      {description && (
        <button
          type="button"
          className="icon-btn icon-btn-sm shrink-0"
          aria-expanded={expanded}
          aria-label={expanded ? t('hideDetails', { title: song.title }) : t('showDetails', { title: song.title })}
          title={expanded ? t('hideDetails', { title: song.title }) : t('showDetails', { title: song.title })}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown className={`size-4 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
      <div className="reveal shrink-0">
        <SongActionsMenu song={song} extra={extraMenu} label={t('moreOptionsFor', { title: song.title })} />
      </div>
      {expanded && description && (
        <div className="basis-full pl-[3.75rem] pr-2 pb-2 text-xs text-muted">
          <p className="font-medium text-fg/80">
            {[song.publishedAt ? formatDate(song.publishedAt, { dateStyle: 'long' }) : null, song.durationSeconds ? formatDuration(song.durationSeconds) : null, views].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 whitespace-pre-line break-words max-h-64 overflow-y-auto">{description}</p>
        </div>
      )}
    </div>
  )
}

export function SongList({ songs, showAlbum, showIndex, showYear, emptyText, extraMenu, contextLabel }: {
  songs: Song[]
  showAlbum?: boolean
  showIndex?: boolean
  showYear?: boolean
  emptyText?: string
  extraMenu?: (song: Song, index: number) => (close: () => void) => ReactNode
  contextLabel?: string
}) {
  const { t } = useTranslation('music')
  const player = usePlayer()
  const shown = useProgressiveCount(songs.length)
  if (songs.length === 0) return <p className="text-sm text-muted py-6 text-center">{emptyText ?? t('noSongs')}</p>
  return (
    <div role="list" aria-label={contextLabel} className="stagger">
      {songs.slice(0, shown).map((s, i) => (
        <div key={`${s.videoId}-${i}`} style={{ ['--i' as string]: i }}>
          <SongRow song={s} index={i} showAlbum={showAlbum} showIndex={showIndex} showYear={showYear} onPlay={() => player.playSongs(songs, i)} extraMenu={extraMenu?.(s, i)} />
        </div>
      ))}
    </div>
  )
}

// ================= Tarjetas =================

interface MediaCardProps {
  to: string
  title: string
  subtitle?: ReactNode
  image: string | null | undefined
  round?: boolean
  onPlay?: () => void
  priority?: boolean
  badge?: ReactNode
  icon?: ReactNode
  /** Abajo a la izquierda de la imagen (p. ej. <CardDuration>) */
  corner?: ReactNode
  /** Canción de la tarjeta: el artista se enlaza a su página */
  song?: Song
}

/** Duración sobre la carátula de una tarjeta de canción */
export function CardDuration({ song }: { song: Pick<Song, 'videoId' | 'duration' | 'durationSeconds'> }) {
  return <SongDuration song={song} className="rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-white" />
}

/** Duración de una canción; si la lista no la trae, se pide al servidor cuando se ve. */
export function SongDuration({ song, className = '', prefix = '' }: { song: Pick<Song, 'videoId' | 'duration' | 'durationSeconds'>; className?: string; prefix?: string }) {
  const known = song.duration || (song.durationSeconds ? formatTime(song.durationSeconds) : '')
  const lazy = useSongStats<HTMLSpanElement>(!known && isYouTubeId(song.videoId) ? song.videoId : null)
  const text = known || (lazy.seconds ? formatTime(lazy.seconds) : '')
  return <span ref={lazy.ref} className={`${text ? '' : 'invisible'} tabular-nums ${className}`}>{text && prefix}{text}</span>
}

export function MediaCard({ to, title, subtitle, image, round, onPlay, priority, badge, icon, corner, song }: MediaCardProps) {
  const { t } = useTranslation('music')
  const hold = useHoldPreview<HTMLDivElement>(song)
  return (
    <div {...hold} className="group relative w-full min-w-0">
      <TLink to={to} className="block rounded-2xl outline-offset-4" aria-label={title}>
        <div className="relative">
          <Cover src={image} size={240} rounded={round ? 'rounded-full' : 'rounded-2xl'} priority={priority} icon={icon} className="w-full cover-hover" />
          {badge && <span className="absolute top-2 left-2">{badge}</span>}
          {corner && <span className="absolute bottom-2 left-2 flex">{corner}</span>}
        </div>
        <p className="mt-2.5 text-sm font-semibold text-fg truncate">{title}</p>
        {subtitle && !song && <p className="text-xs text-muted truncate">{subtitle}</p>}
      </TLink>
      {/* Con canción: el artista enlaza a su página (fuera del enlace de la tarjeta, no se pueden anidar) */}
      {song && <p className="text-xs text-muted truncate"><ArtistLinks song={song} /></p>}
      {onPlay && (
        <button
          type="button"
          onClick={onPlay}
          className="reveal absolute right-2 top-[calc(100%-5.25rem)] grid place-items-center size-11 rounded-full bg-accent text-on-accent shadow-lift transition-[opacity,translate,scale] hover:scale-105 active:scale-95 group-hover:-translate-y-1"
          aria-label={t('playTitle', { title })}
        >
          <Play className="size-5 fill-current ml-0.5" aria-hidden />
        </button>
      )}
    </div>
  )
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-4 gap-y-6 stagger">{children}</div>
}

export function CardRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="scroller stagger" role="list" aria-label={label}>
      {children}
    </div>
  )
}

export function CardRowItem({ children, index = 0 }: { children: ReactNode; index?: number }) {
  return <div role="listitem" className="w-36 sm:w-44" style={{ ['--i' as string]: index }}>{children}</div>
}

export function DurationBadge({ seconds }: { seconds: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      <Clock className="size-3.5" aria-hidden /> {formatTime(seconds)}
    </span>
  )
}

export function totalDuration(songs: Song[]): number {
  return songs.reduce((acc, s) => acc + (s.durationSeconds || 0), 0)
}

export function RemoveFromListItem({ onClick, label }: { onClick: () => void; label?: string }) {
  return <MenuItem icon={<Trash2 />} danger onClick={onClick}>{label ?? i18n.t('music:menu.removeFromPlaylist')}</MenuItem>
}
