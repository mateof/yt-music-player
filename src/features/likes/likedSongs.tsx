import { useEffect, useSyncExternalStore } from 'react'
import { useApp } from '../../context/AppContext'
import { usePlayer } from '../../player/PlayerContext'
import { LikeStatus, Song, getLikedSongs } from '../../services/api'

/**
 * Canciones que me gustan, para pintar el corazón aunque la canción venga de una lista sin
 * `likeStatus` (búsqueda, inicio, charts…) o de la cola guardada (con el estado de cuando se añadió).
 *
 * Se guardan los ids en localStorage (al recargar el corazón sale enseguida) y se sincronizan con
 * «Canciones que me gustan» al iniciar sesión y, como mucho, cada 10 minutos al volver a la app.
 * Lo que se marca o desmarca aquí se aplica al momento.
 */
const KEY = 'yt-music-liked-ids'
const SYNC_EVERY = 10 * 60_000
const LIMIT = 5000

let liked: Set<string> | null = read()
let version = 0
let lastSync = 0
let syncing: Promise<void> | null = null
// Cambios hechos mientras se descarga la lista: se aplican encima de lo que llegue
let pending: Map<string, boolean> | null = null
const listeners = new Set<() => void>()

function read(): Set<string> | null {
  try {
    const raw = localStorage.getItem(KEY)
    const ids = raw ? JSON.parse(raw) : null
    return Array.isArray(ids) ? new Set(ids.filter((x): x is string => typeof x === 'string')) : null
  } catch {
    return null
  }
}

function commit() {
  try {
    if (liked) localStorage.setItem(KEY, JSON.stringify([...liked]))
    else localStorage.removeItem(KEY)
  } catch { /* almacenamiento lleno o bloqueado: queda en memoria */ }
  version++
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** La valoración que acaba de guardar el usuario (o que ya confirmó YouTube). */
export function noteRating(videoId: string, rating: LikeStatus) {
  const like = rating === 'LIKE'
  pending?.set(videoId, like)
  if (!liked) {
    if (!like) return
    liked = new Set()
  }
  if (liked.has(videoId) === like) return
  if (like) liked.add(videoId)
  else liked.delete(videoId)
  commit()
}

/** Lista completa ya descargada (p. ej. al abrir «Canciones que me gustan»). */
export function replaceLiked(ids: string[]) {
  liked = new Set(ids)
  pending?.forEach((like, id) => { if (like) liked!.add(id); else liked!.delete(id) })
  lastSync = Date.now()
  commit()
}

function clearLiked() {
  if (!liked) return
  liked = null
  lastSync = 0
  commit()
}

function sync(force = false): Promise<void> {
  if (syncing) return syncing
  if (!force && Date.now() - lastSync < SYNC_EVERY) return Promise.resolve()
  pending = new Map()
  syncing = getLikedSongs(LIMIT)
    .then((r) => replaceLiked(r.tracks.map((t) => t.videoId)))
    .catch(() => { /* sin conexión: se queda lo guardado */ })
    .finally(() => { syncing = null; pending = null })
  return syncing
}

/**
 * Valoración de una canción: la que se ha puesto en esta sesión; si no, la de la lista de me gusta
 * (si ya se conoce); si no, la que trae la canción.
 */
export function resolveRating(song: Pick<Song, 'videoId' | 'likeStatus'>, session?: LikeStatus): LikeStatus {
  if (session) return session
  if (liked) {
    if (liked.has(song.videoId)) return 'LIKE'
    return song.likeStatus === 'DISLIKE' ? 'DISLIKE' : 'INDIFFERENT'
  }
  return song.likeStatus ?? 'INDIFFERENT'
}

export function useRating(song: Pick<Song, 'videoId' | 'likeStatus'> | null | undefined): LikeStatus {
  const { ratings } = usePlayer()
  useSyncExternalStore(subscribe, () => version)
  return song ? resolveRating(song, ratings[song.videoId]) : 'INDIFFERENT'
}

/** Mantiene la lista al día con la sesión de YouTube Music (montado una vez en la app). */
export function LikedSongsSync() {
  const app = useApp()
  const authenticated = app.authStatus?.authenticated
  useEffect(() => {
    if (authenticated === false) return clearLiked() // sesión cerrada: no son de nadie
    if (!authenticated) return // aún no se sabe (o el servidor no responde): se queda lo guardado
    void sync(true)
    const onVisible = () => { if (document.visibilityState === 'visible') void sync() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [authenticated])
  return null
}
