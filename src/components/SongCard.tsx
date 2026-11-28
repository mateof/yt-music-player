import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Song, getDownloadUrl, triggerDownload } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useUi } from '../context/UiContext'
import { getProgress } from '../player/positions'

interface SongCardProps {
  song: Song
  /** Reproduce la canción dentro de su lista (para que la cola sea la lista). */
  onPlay: (song: Song) => void
  onPodcastClick?: (podcastId: string) => void
  /** Si se indica, muestra "Quitar de la playlist" en el menú. */
  onRemove?: (song: Song) => void
  /** Texto secundario a la derecha (p.ej. fecha de un episodio). */
  extra?: string | null
}

export function SongCard({ song, onPlay, onPodcastClick, onRemove, extra }: SongCardProps) {
  const navigate = useNavigate()
  const player = usePlayer()
  const ui = useUi()
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const isPodcast = song.type === 'podcast' && !!song.podcastId
  const isCurrentSong = !isPodcast && player.isCurrentSong(song)
  const isPlaying = isCurrentSong && player.playback.isPlaying
  const progress = !isPodcast && song.videoId && song.type === 'episode' ? getProgress(song.videoId) : null

  useEffect(() => {
    if (!menuOpen) return
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menuOpen])

  const handleClick = () => {
    if (isPodcast && onPodcastClick && song.podcastId) {
      onPodcastClick(song.podcastId)
    } else if (song.videoId) {
      onPlay(song)
    }
  }

  const stop = (e: React.MouseEvent) => e.stopPropagation()

  const runMenu = (fn: () => void | Promise<void>) => async (e: React.MouseEvent) => {
    e.stopPropagation()
    setMenuOpen(false)
    try {
      setBusy(true)
      await fn()
    } catch {
      ui.notify('No se pudo completar la accion', 'error')
    } finally {
      setBusy(false)
    }
  }

  const artists = song.artists?.filter((a) => a.name) ?? []
  const albumId = song.album?.id ?? song.albumId ?? null

  const renderArtists = () => {
    if (artists.length > 0 && artists.some((a) => a.id)) {
      return artists.map((a, i) => (
        <span key={`${a.name}-${i}`}>
          {i > 0 && ', '}
          {a.id ? (
            <button
              onClick={(e) => { e.stopPropagation(); navigate(`/artist/${encodeURIComponent(a.id!)}`) }}
              className="hover:underline hover:text-white"
            >
              {a.name}
            </button>
          ) : a.name}
        </span>
      ))
    }
    if (song.artistId) {
      return (
        <button
          onClick={(e) => { e.stopPropagation(); navigate(`/artist/${encodeURIComponent(song.artistId!)}`) }}
          className="hover:underline hover:text-white"
        >
          {song.artist}
        </button>
      )
    }
    return song.artist
  }

  return (
    <div
      onClick={handleClick}
      className={`group flex items-center gap-3 sm:gap-4 p-3 rounded-lg cursor-pointer transition-all hover:bg-gray-800 ${
        isCurrentSong ? 'bg-gray-800 border border-red-500' : ''
      }`}
    >
      <div className="relative w-14 h-14 flex-shrink-0">
        {song.thumbnail ? (
          <img
            src={song.thumbnail}
            alt={song.title}
            loading="lazy"
            className={`w-full h-full object-cover ${isPodcast ? 'rounded-lg' : 'rounded'}`}
          />
        ) : (
          <div className="w-full h-full bg-gray-700 rounded flex items-center justify-center">
            <svg className="w-6 h-6 text-gray-500" fill="currentColor" viewBox="0 0 20 20">
              <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
            </svg>
          </div>
        )}
        {isPlaying && (
          <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center rounded">
            <div className="flex gap-0.5">
              <span className="w-1 h-4 bg-red-500 animate-pulse" style={{ animationDelay: '0ms' }} />
              <span className="w-1 h-4 bg-red-500 animate-pulse" style={{ animationDelay: '150ms' }} />
              <span className="w-1 h-4 bg-red-500 animate-pulse" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}
        {isPodcast && (
          <div className="absolute bottom-0 right-0 bg-purple-600 rounded px-1 text-xs text-white">
            Podcast
          </div>
        )}
        {progress !== null && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60 rounded-b overflow-hidden">
            <div className="h-full bg-red-500" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3 className={`font-medium truncate ${isCurrentSong ? 'text-red-500' : 'text-white'}`}>
          {song.title}
        </h3>
        <p className="text-sm text-gray-400 truncate">
          {renderArtists()}
          {song.album?.name && (
            <>
              {' · '}
              {albumId ? (
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/album/${encodeURIComponent(albumId)}`) }}
                  className="hover:underline hover:text-white"
                >
                  {song.album.name}
                </button>
              ) : song.album.name}
            </>
          )}
        </p>
      </div>

      {extra && <span className="hidden sm:inline text-xs text-gray-500 flex-shrink-0">{extra}</span>}

      {isPodcast ? (
        <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      ) : (
        <span className="text-sm text-gray-500 flex-shrink-0">{song.duration || '--:--'}</span>
      )}

      {song.videoId && !isPodcast && (
        <div className="relative flex-shrink-0" ref={menuRef} onClick={stop}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            disabled={busy}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-full transition-colors disabled:opacity-50"
            title="Mas opciones"
            aria-label="Mas opciones"
          >
            {busy ? (
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 8a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4z" />
              </svg>
            )}
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 w-56 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-30 py-1 text-sm">
              <MenuItem onClick={runMenu(() => player.playNextSongs([song]))}>Reproducir a continuacion</MenuItem>
              <MenuItem onClick={runMenu(() => player.addSongsToQueue([song]))}>Añadir a la cola</MenuItem>
              <MenuItem onClick={runMenu(() => player.startRadio(song))}>Iniciar radio</MenuItem>
              {ui.isAuthenticated && (
                <MenuItem onClick={runMenu(() => ui.openAddToPlaylist(song))}>Añadir a playlist...</MenuItem>
              )}
              {onRemove && (
                <MenuItem onClick={runMenu(() => onRemove(song))} danger>Quitar de esta playlist</MenuItem>
              )}
              {artists.find((a) => a.id) && (
                <MenuItem onClick={runMenu(() => navigate(`/artist/${encodeURIComponent(artists.find((a) => a.id)!.id!)}`))}>Ir al artista</MenuItem>
              )}
              {albumId && (
                <MenuItem onClick={runMenu(() => navigate(`/album/${encodeURIComponent(albumId)}`))}>Ir al album</MenuItem>
              )}
              <MenuItem onClick={runMenu(() => triggerDownload(getDownloadUrl(song.videoId)))}>Descargar MP3</MenuItem>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MenuItem({ children, onClick, danger = false }: { children: React.ReactNode; onClick: (e: React.MouseEvent) => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-4 py-2 hover:bg-gray-700 ${danger ? 'text-red-400' : 'text-gray-200'}`}
    >
      {children}
    </button>
  )
}
