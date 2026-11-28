import { useEffect, useState } from 'react'
import { Song, getServerState, putServerState } from '../../services/api'
import { getAudioSettings } from '../../player/audioSettings'

/**
 * "Escuchar más tarde": lista de canciones/episodios guardada en el estado del usuario del
 * servidor (`/api/me/state`, campo `listen_later`), así se sincroniza entre dispositivos.
 * localStorage es la copia inmediata (y sin conexión). El estado del servidor es un único
 * documento que también usa el reproductor, así que se escribe con lectura-modificación-escritura.
 */

export interface LaterItem {
  song: Song
  addedAt: number
}

/** Campos que el reproductor debe conservar al escribir su estado en el servidor. */
export interface LaterServerFields {
  listen_later?: LaterItem[]
  listen_later_at?: number
}

const KEY = 'yt-music-listen-later'
const EVENT = 'listen-later-changed'
const MAX_ITEMS = 200

interface Stored {
  items: LaterItem[]
  /** Momento del último cambio local (ms); sirve para decidir qué copia es más reciente. */
  at: number
}

function load(): Stored {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as Stored | null
    if (v && Array.isArray(v.items)) return { items: v.items.filter((i) => i?.song?.videoId), at: Number(v.at) || 0 }
  } catch {
    // ignorar
  }
  return { items: [], at: 0 }
}

let current: Stored = load()

function save(next: Stored, emit = true): void {
  current = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // ignorar
  }
  if (emit) window.dispatchEvent(new Event(EVENT))
}

export function getListenLater(): LaterItem[] {
  return current.items
}

/** Campos para incluir en el estado que el reproductor sube al servidor. */
export function laterServerFields(): LaterServerFields {
  return { listen_later: current.items, listen_later_at: current.at }
}

export function isInListenLater(videoId: string): boolean {
  return current.items.some((i) => i.song.videoId === videoId)
}

let pushTimer: number | null = null

/** Sube la lista conservando el resto del estado del servidor (cola del reproductor, etc.). */
async function pushToServer(): Promise<void> {
  if (!getAudioSettings().syncServer) return
  try {
    const remote = await getServerState<Record<string, unknown>>()
    const base = remote.state && typeof remote.state === 'object' ? remote.state : {}
    await putServerState({ ...base, ...laterServerFields() })
  } catch {
    // sin conexión: se reintentará en el siguiente cambio o al volver a la app
  }
}

function schedulePush(): void {
  if (pushTimer !== null) window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => {
    pushTimer = null
    pushToServer()
  }, 800)
}

function setItems(items: LaterItem[]): void {
  save({ items: items.slice(0, MAX_ITEMS), at: Date.now() })
  schedulePush()
}

/** Quita campos pesados o efímeros antes de guardar. */
function slim(song: Song): Song {
  const { description: _d, likeStatus: _l, setVideoId: _s, ...rest } = song
  return rest
}

export function addToListenLater(song: Song): void {
  if (!song.videoId || isInListenLater(song.videoId)) return
  setItems([{ song: slim(song), addedAt: Date.now() }, ...current.items])
}

export function removeFromListenLater(videoId: string): void {
  setItems(current.items.filter((i) => i.song.videoId !== videoId))
}

/** Devuelve true si la canción ha quedado en la lista. */
export function toggleListenLater(song: Song): boolean {
  if (isInListenLater(song.videoId)) {
    removeFromListenLater(song.videoId)
    return false
  }
  addToListenLater(song)
  return true
}

export function clearListenLater(): void {
  setItems([])
}

/** Combina la copia del servidor con la local (gana la más reciente). */
export function mergeListenLaterFromServer(state: unknown): void {
  const s = state as LaterServerFields | null
  if (!s || !Array.isArray(s.listen_later)) return
  const remoteAt = Number(s.listen_later_at) || 0
  if (remoteAt > current.at) save({ items: s.listen_later.filter((i) => i?.song?.videoId), at: remoteAt })
  else if (current.at > remoteAt) schedulePush()
}

let syncing = false

/** Lee el estado del servidor y actualiza la lista. */
export async function syncListenLater(): Promise<void> {
  if (syncing || !getAudioSettings().syncServer) return
  syncing = true
  try {
    const remote = await getServerState<LaterServerFields>()
    if (remote.state && Array.isArray(remote.state.listen_later)) mergeListenLaterFromServer(remote.state)
    else if (current.items.length) schedulePush()
  } catch {
    // ignorar
  } finally {
    syncing = false
  }
}

let started = false

/** Sincroniza al arrancar y cada vez que la app vuelve a primer plano. */
function startSync(): void {
  if (started || typeof window === 'undefined') return
  started = true
  syncListenLater()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncListenLater()
  })
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      current = load()
      window.dispatchEvent(new Event(EVENT))
    }
  })
}

export function useListenLater(): LaterItem[] {
  const [items, setItemsState] = useState(current.items)
  useEffect(() => {
    startSync()
    const on = () => setItemsState(current.items)
    on()
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return items
}

export function useIsInListenLater(videoId: string | null | undefined): boolean {
  const items = useListenLater()
  return !!videoId && items.some((i) => i.song.videoId === videoId)
}
