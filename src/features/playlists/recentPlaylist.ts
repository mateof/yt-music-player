import { useEffect, useSyncExternalStore } from 'react'
import i18n from '../../i18n'
import { Song, addSongToPlaylist, getBackendUrl, getErrorMessage, getPlaylistsContaining } from '../../services/api'
import { toast } from '../../ui/toast'

/**
 * Última playlist a la que se ha añadido una canción. Durante WINDOW (se renueva con cada canción
 * que se añade) el menú ofrece «Añadir a X» directamente, además de «Añadir a otra playlist…».
 * Se guarda en el dispositivo y es de cada servidor.
 */
const KEY = 'yt-music-recent-playlist'
const WINDOW = 60 * 60_000

interface Recent {
  playlistId: string
  title: string
  at: number
  server: string
}

let recent: Recent | null = read()
let version = 0
const listeners = new Set<() => void>()

function read(): Recent | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null') as Recent | null
    return r && typeof r.playlistId === 'string' && typeof r.at === 'number' ? r : null
  } catch {
    return null
  }
}

function save(next: Recent | null) {
  recent = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch { /* almacenamiento bloqueado: queda en memoria */ }
  version++
  listeners.forEach((l) => l())
}

function current(): Recent | null {
  if (!recent || Date.now() - recent.at > WINDOW || recent.server !== getBackendUrl()) return null
  return recent
}

/** Se ha añadido una canción a esta playlist (desde el diálogo, al crearla o con el atajo). */
export function rememberPlaylist(playlistId: string, title: string): void {
  save({ playlistId, title, at: Date.now(), server: getBackendUrl() })
}

/** Se ha quitado la canción de esa playlist (p. ej. era la que no era): deja de ofrecerse. */
export function forgetPlaylist(playlistId: string): void {
  if (recent?.playlistId === playlistId) save(null)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** La playlist del atajo, o null si no hay o ha pasado la hora. */
export function useRecentPlaylist(): { playlistId: string; title: string } | null {
  useSyncExternalStore(subscribe, () => version)
  const r = current()
  // Al caducar, que el menú vuelva a ser una sola opción aunque no cambie nada más
  useEffect(() => {
    if (!r) return
    const id = window.setTimeout(() => { version++; listeners.forEach((l) => l()) }, r.at + WINDOW - Date.now() + 50)
    return () => window.clearTimeout(id)
  }, [r])
  return r ? { playlistId: r.playlistId, title: r.title } : null
}

/**
 * Añade la canción a la playlist del atajo. El aviso trae «Otra playlist» para abrir el diálogo
 * (allí aparece marcada y se puede quitar). Si ya estaba, no la duplica.
 */
export async function quickAddToPlaylist(song: Song, openDialog: (song: Song) => void): Promise<void> {
  const r = current()
  if (!r) return openDialog(song)
  const t = i18n.getFixedT(null, 'dialogs')
  const other = { label: t('addToPlaylist.other'), onClick: () => openDialog(song) }
  try {
    const inside = await getPlaylistsContaining(song.videoId).then((x) => x.playlistIds).catch(() => [] as string[])
    if (inside.includes(r.playlistId)) {
      rememberPlaylist(r.playlistId, r.title)
      toast(t('addToPlaylist.already', { title: r.title }), 'info', { action: other })
      return
    }
    await addSongToPlaylist(r.playlistId, song.videoId)
    rememberPlaylist(r.playlistId, r.title)
    toast(t('addToPlaylist.added', { title: r.title }), 'success', { action: other, timeout: 7000 })
  } catch (e) {
    toast(getErrorMessage(e, t('addToPlaylist.addError')), 'error', { action: other })
  }
}
