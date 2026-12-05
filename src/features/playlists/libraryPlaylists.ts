import { useEffect, useSyncExternalStore } from 'react'
import { Playlist, getErrorMessage, getLibraryPlaylists, playlistEvents } from '../../services/api'

/**
 * Playlists de la biblioteca, compartidas por toda la app (diálogo «Añadir a playlist», Biblioteca,
 * alarmas) para no pedírselas a YouTube cada vez.
 *
 * - Se guardan TTL en memoria. El servidor también las guarda (por cuenta) y las invalida con los
 *   cambios que pasan por él.
 * - La primera carga desde que se abre la app pide `fresh` (lo cambiado en YouTube Music se ve al recargar).
 * - Crear, renombrar o borrar una playlist las da por caducadas (se piden al siguiente uso, sin dejar
 *   de mostrar las que había); añadir o quitar canciones solo ajusta su número.
 */
const TTL = 30 * 60_000

let data: Playlist[] | null = null
let at = 0
let error: string | null = null
let pending: Promise<Playlist[]> | null = null
let freshNext = true
let version = 0
const listeners = new Set<() => void>()

function emit() {
  version++
  listeners.forEach((l) => l())
}

/** Las playlists (de memoria si son recientes). `force`: volver a pedirlas a YouTube. */
export function loadLibraryPlaylists(force = false): Promise<Playlist[]> {
  if (!force && data && Date.now() - at < TTL) return Promise.resolve(data)
  if (pending && !force) return pending
  const fresh = force || freshNext
  freshNext = false
  const p: Promise<Playlist[]> = getLibraryPlaylists(fresh)
    .then((list) => {
      if (pending === p) {
        data = list
        at = Date.now()
        error = null
        pending = null
        emit()
      }
      return list
    })
    .catch((e: unknown) => {
      if (pending === p) {
        pending = null
        if (fresh) freshNext = true
        error = getErrorMessage(e)
        emit()
      }
      throw e
    })
  pending = p
  error = null
  emit()
  return p
}

/** Lo guardado ya no vale (cambio de servidor, de usuario o de sesión de YouTube). */
export function clearLibraryPlaylists(): void {
  data = null
  at = 0
  error = null
  pending = null
  freshNext = true
  emit()
}

playlistEvents.addEventListener('changed', () => {
  at = 0 // se siguen mostrando; se vuelven a pedir al siguiente uso
  emit()
})
playlistEvents.addEventListener('count', (e) => {
  const { playlistId, delta } = (e as CustomEvent<{ playlistId: string; delta: number }>).detail
  if (!data?.some((p) => p.playlistId === playlistId)) return
  data = data.map((p) => (p.playlistId === playlistId && typeof p.trackCount === 'number' ? { ...p, trackCount: Math.max(0, p.trackCount + delta) } : p))
  emit()
})

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** Playlists de la biblioteca; las carga (o las refresca si caducaron) al montar si `enabled`. */
export function useLibraryPlaylists(enabled = true) {
  useSyncExternalStore(subscribe, () => version)
  const stale = !data || Date.now() - at >= TTL
  useEffect(() => {
    if (enabled && stale && !pending) loadLibraryPlaylists().catch(() => undefined)
  }, [enabled, stale])
  return {
    data: enabled ? data : null,
    loading: enabled && !data && (!!pending || (stale && !error)),
    /** Volviendo a pedirlas mientras se muestran las que había */
    refreshing: enabled && !!data && !!pending,
    error: enabled ? error : null,
    reload: () => { loadLibraryPlaylists(true).catch(() => undefined) },
  }
}
