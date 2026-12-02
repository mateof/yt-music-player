import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Disc3, Loader2 } from 'lucide-react'
import { AlbumRef, Song, getSongAlbum } from '../../services/api'
import type { QueueItem } from '../../player/queue'
import { MenuItem } from '../../ui/primitives'
import { useTransitionNavigate } from '../../ui/navigation'

export function albumHref(id: string): string {
  return `/album/${encodeURIComponent(id)}`
}

/** Búsqueda de álbumes por nombre (y artista): para las pistas que solo traen el nombre. */
export function albumSearchHref(name: string, artist?: string | null): string {
  return `/search?${new URLSearchParams({ q: [name, artist].filter(Boolean).join(' '), type: 'albums' })}`
}

/** Álbum con id que ya trae la canción (sin pedir nada). */
export function knownAlbum(song: Pick<Song, 'album' | 'albumId'>): AlbumRef | null {
  const id = song.albumId ?? song.album?.id
  return id ? { name: song.album?.name ?? '', id } : null
}

// Lo ya resuelto (también «no tiene») y lo que está en camino, para no repetir peticiones
const resolved = new Map<string, AlbumRef | null>()
const inflight = new Map<string, Promise<AlbumRef | null>>()

function resolveAlbum(videoId: string): Promise<AlbumRef | null> {
  if (resolved.has(videoId)) return Promise.resolve(resolved.get(videoId) ?? null)
  let p = inflight.get(videoId)
  if (!p) {
    p = getSongAlbum(videoId)
      .catch(() => null) // servidor anterior a 1.4.15 o sin conexión: sin enlace
      .then((a) => {
        const album = a?.id ? a : null
        resolved.set(videoId, album)
        inflight.delete(videoId)
        return album
      })
    inflight.set(videoId, p)
  }
  return p
}

/** Álbum de lo que suena: el de la canción o, en las descargas, el de su vídeo de YouTube si se conoce. */
export function useCurrentAlbum(cur: QueueItem | null, enabled = true): SongAlbumState {
  const remote = cur?.kind === 'remote' ? cur.song : null
  const videoId = remote ? (canHaveAlbum(remote) ? remote.videoId : null) : cur?.kind === 'local' ? cur.track.videoId : null
  const known = remote ? knownAlbum(remote) : null
  const state = useSongAlbum(videoId, known, enabled)
  // El id puede venir sin nombre (albumId suelto): se completa con el de la canción
  const name = state.album?.name || remote?.album?.name || ''
  return state.album ? { ...state, album: { ...state.album, name } } : state
}

export type SongAlbumState = { album: AlbumRef | null; loading: boolean }

/**
 * Álbum de una canción: el que trae o, si no, el que averigua el servidor (una vez por canción).
 * Solo pide cuando `enabled` (al abrir el menú o el reproductor), nunca para episodios.
 */
export function useSongAlbum(videoId: string | null | undefined, known: AlbumRef | null, enabled = true): SongAlbumState {
  const canAsk = !known && !!videoId && enabled
  const [state, setState] = useState<{ id: string; album: AlbumRef | null } | null>(null)

  useEffect(() => {
    if (!canAsk || !videoId) return
    let alive = true
    resolveAlbum(videoId).then((album) => { if (alive) setState({ id: videoId, album }) })
    return () => { alive = false }
  }, [canAsk, videoId])

  if (known) return { album: known, loading: false }
  if (!canAsk || !videoId) return { album: null, loading: false }
  if (resolved.has(videoId)) return { album: resolved.get(videoId) ?? null, loading: false }
  if (state?.id === videoId) return { album: state.album, loading: false }
  return { album: null, loading: true }
}

/** Canción → si se puede preguntar por su álbum (los episodios y podcasts no tienen). */
export function canHaveAlbum(song: Pick<Song, 'type' | 'podcastId'>): boolean {
  return song.type !== 'episode' && !song.podcastId
}

/**
 * «Ir al álbum» en un menú. Con el id lo abre; si no, lo busca al abrirse el menú (mientras, deshabilitado).
 * Si no lo hay pero se conoce el nombre (descargas, etiquetas), busca el álbum por nombre.
 */
export function GoToAlbumItem({ videoId, known, albumName, artist, close }: {
  videoId?: string | null
  known: AlbumRef | null
  albumName?: string | null
  artist?: string | null
  close: () => void
}) {
  const { t } = useTranslation('music')
  const go = useTransitionNavigate()
  const { album, loading } = useSongAlbum(videoId, known)
  if (loading) return <MenuItem icon={<Loader2 className="animate-spin" />} disabled onClick={() => undefined}>{t('menu.goToAlbum')}</MenuItem>
  if (album) return <MenuItem icon={<Disc3 />} onClick={() => { close(); go(albumHref(album.id!)) }}>{t('menu.goToAlbum')}</MenuItem>
  if (albumName) return <MenuItem icon={<Disc3 />} onClick={() => { close(); go(albumSearchHref(albumName, artist)) }}>{t('menu.findAlbum')}</MenuItem>
  return null
}
