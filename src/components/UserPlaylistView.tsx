import { useState, useEffect, useRef, useCallback } from 'react'
import {
  PlaylistDetail,
  LikedSongs,
  Song,
  getPlaylistDetail,
  getLikedSongs,
  downloadPlaylistToServer,
  syncPlaylistToServer,
  removeSongFromPlaylist,
} from '../services/api'
import { SongListActions } from './SongList'
import { SongCard } from './SongCard'
import { usePlayer } from '../player/PlayerContext'
import { useJobs } from '../context/JobsContext'
import { useUi } from '../context/UiContext'

const TRACKS_PER_PAGE = 50
const LIKED_FIRST_PAGE = 100
const LIKED_FULL_LIMIT = 5000
/** ID de YouTube Music para "Canciones que me gustan". */
const LIKED_PLAYLIST_ID = 'LM'

interface UserPlaylistViewProps {
  playlistId: string | null // null = liked songs
  onBack: () => void
}

export function UserPlaylistView({ playlistId, onBack }: UserPlaylistViewProps) {
  const jobs = useJobs()
  const ui = useUi()
  const [playlist, setPlaylist] = useState<PlaylistDetail | LikedSongs | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingRest, setLoadingRest] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState<'download' | 'sync' | null>(null)

  // Infinite scroll (renderizado progresivo)
  const [displayCount, setDisplayCount] = useState(TRACKS_PER_PAGE)
  const loaderRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    setDisplayCount(TRACKS_PER_PAGE)
    setLoading(true)
    setError(null)
    setPlaylist(null)

    const load = async () => {
      try {
        if (playlistId) {
          const data = await getPlaylistDetail(playlistId)
          if (!cancelled) setPlaylist(data)
        } else {
          // Primero una página pequeña para mostrar algo rápido, luego el resto en segundo plano
          const first = await getLikedSongs(LIKED_FIRST_PAGE)
          if (cancelled) return
          setPlaylist(first)
          setLoading(false)
          if (first.tracks.length >= LIKED_FIRST_PAGE) {
            setLoadingRest(true)
            try {
              const full = await getLikedSongs(LIKED_FULL_LIMIT)
              if (!cancelled) setPlaylist(full)
            } finally {
              if (!cancelled) setLoadingRest(false)
            }
          }
        }
      } catch {
        if (!cancelled) setError('Error al cargar la playlist')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [playlistId])

  const isLikedSongs = !playlistId
  const allTracks = playlist ? playlist.tracks : []
  const visibleTracks = allTracks.slice(0, displayCount)
  const hasMore = displayCount < allTracks.length
  const title = playlist?.title || (isLikedSongs ? 'Canciones que me gustan' : 'Playlist')
  const thumbnail = playlist && 'thumbnail' in playlist ? playlist.thumbnail : null

  const loadMore = useCallback(() => {
    setDisplayCount((prev) => Math.min(prev + TRACKS_PER_PAGE, allTracks.length))
  }, [allTracks.length])

  useEffect(() => {
    if (!hasMore) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore()
      },
      { threshold: 0.1 }
    )
    const el = loaderRef.current
    if (el) observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loadMore])

  const handleDownloadAll = async () => {
    if (!allTracks.length) return
    setStarting('download')
    try {
      const tracksToDownload = allTracks
        .filter((t) => t.videoId)
        .map((t) => ({ videoId: t.videoId, title: t.title, artist: t.artist }))
      const res = await downloadPlaylistToServer(title, tracksToDownload)
      jobs.trackJob(res.job_id)
      ui.notify(`Descarga de "${title}" iniciada en el servidor`, 'success')
    } catch {
      ui.notify('Error al iniciar la descarga', 'error')
    } finally {
      setStarting(null)
    }
  }

  const handleSync = async () => {
    setStarting('sync')
    try {
      const res = await syncPlaylistToServer(playlistId ?? LIKED_PLAYLIST_ID, title)
      jobs.trackJob(res.job_id)
      ui.notify(`Sincronizando "${title}": se descargaran solo las canciones nuevas`, 'success')
    } catch {
      ui.notify('Error al iniciar la sincronizacion', 'error')
    } finally {
      setStarting(null)
    }
  }

  const handleRemove = async (song: Song) => {
    if (!playlistId) return
    if (!confirm(`¿Quitar "${song.title}" de la playlist?`)) return
    const res = await removeSongFromPlaylist(playlistId, song.videoId, song.setVideoId)
    if (!res.success) throw new Error(res.message)
    setPlaylist((p) =>
      p ? { ...p, tracks: p.tracks.filter((t) => !(t.videoId === song.videoId && (t.setVideoId ?? null) === (song.setVideoId ?? null))), trackCount: Math.max(0, p.trackCount - 1) } : p
    )
    ui.notify('Cancion quitada de la playlist', 'success')
  }

  const activeJob = jobs.jobs.find((j) => j.playlist_name === title && (j.status === 'queued' || j.status === 'running'))

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <svg className="animate-spin h-8 w-8 text-red-500" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    )
  }

  if (error || !playlist) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">{error || 'Playlist no encontrada'}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600"
        >
          Volver
        </button>
      </div>
    )
  }

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Header de la playlist */}
      <div className="flex items-start gap-4 mb-6">
        <button
          onClick={onBack}
          className="p-2 text-gray-400 hover:text-white transition-colors"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        {isLikedSongs ? (
          <div className="w-24 h-24 sm:w-32 sm:h-32 flex-shrink-0 bg-gradient-to-br from-purple-500 to-blue-500 rounded-lg flex items-center justify-center">
            <svg className="w-16 h-16 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
          </div>
        ) : thumbnail ? (
          <img
            src={thumbnail}
            alt={title}
            className="w-24 h-24 sm:w-32 sm:h-32 flex-shrink-0 object-cover rounded-lg"
          />
        ) : (
          <div className="w-24 h-24 sm:w-32 sm:h-32 flex-shrink-0 bg-gray-700 rounded-lg flex items-center justify-center">
            <svg className="w-16 h-16 text-gray-500" fill="currentColor" viewBox="0 0 24 24">
              <path d="M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z" />
            </svg>
          </div>
        )}

        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-white mb-1">{title}</h1>
          {'description' in playlist && playlist.description && (
            <p className="text-sm text-gray-500 line-clamp-3 mb-2">{playlist.description}</p>
          )}
          <p className="text-sm text-gray-400">
            {allTracks.length} canciones
            {loadingRest && <span className="ml-2 text-gray-500">(cargando el resto...)</span>}
          </p>

          {allTracks.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={handleDownloadAll}
                disabled={starting !== null || !!activeJob}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm flex items-center gap-2 disabled:opacity-50"
                title="Descarga todas las canciones al servidor en segundo plano"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                {starting === 'download' ? 'Iniciando...' : 'Descargar al servidor'}
              </button>
              <button
                onClick={handleSync}
                disabled={starting !== null || !!activeJob}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm flex items-center gap-2 disabled:opacity-50"
                title="Descarga solo las canciones que aun no estan en el servidor"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {starting === 'sync' ? 'Iniciando...' : 'Sincronizar'}
              </button>
            </div>
          )}

          {activeJob && (
            <div className="mt-3 p-3 rounded-lg text-sm bg-gray-800 text-gray-300">
              <p>
                Descargando en el servidor: {activeJob.done}/{activeJob.total}
                {activeJob.current && <span className="text-gray-500"> · {activeJob.current}</span>}
              </p>
              <div className="h-1.5 bg-gray-700 rounded mt-2 overflow-hidden">
                <div className="h-full bg-green-500 transition-all" style={{ width: `${activeJob.total ? (activeJob.done / activeJob.total) * 100 : 0}%` }} />
              </div>
            </div>
          )}
        </div>
      </div>

      {allTracks.length > 0 && <SongListActions songs={allTracks.filter((t) => t.videoId)} />}

      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white mb-3">
          Canciones
          {allTracks.length > visibleTracks.length && (
            <span className="text-sm font-normal text-gray-400 ml-2">
              (mostrando {visibleTracks.length} de {allTracks.length})
            </span>
          )}
        </h2>
      </div>

      <PlaylistSongs
        visible={visibleTracks}
        all={allTracks}
        onRemove={playlistId ? handleRemove : undefined}
      />

      {hasMore && (
        <div ref={loaderRef} className="flex justify-center py-6">
          <span className="text-gray-500 text-sm">Desplazate para ver mas...</span>
        </div>
      )}

      {allTracks.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          No hay canciones en esta playlist
        </div>
      )}
    </div>
  )
}

/** Renderiza solo las visibles, pero la cola usa la playlist completa. */
function PlaylistSongs({ visible, all, onRemove }: { visible: Song[]; all: Song[]; onRemove?: (song: Song) => Promise<void> }) {
  const player = usePlayer()
  const playable = all.filter((s) => s.videoId)
  return (
    <div className="space-y-1">
      {visible.map((track, i) => (
        <SongCard
          key={`${track.videoId}-${track.setVideoId || i}`}
          song={track}
          onPlay={(song) => player.playSongs(playable, Math.max(0, playable.findIndex((s) => s.videoId === song.videoId)))}
          onRemove={onRemove}
        />
      ))}
    </div>
  )
}
