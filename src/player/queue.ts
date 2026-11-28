import { LocalTrack, Song } from '../services/api'

/**
 * Modelo de cola.
 *
 * `items` es SIEMPRE el orden de reproducción y `pos` la posición actual en él.
 * Cuando el aleatorio está activo, `original` guarda el orden previo para poder
 * restaurarlo al desactivarlo (conservando la canción actual).
 */

export type QueueItem =
  /** `auto`: añadida por la reproducción automática (canciones relacionadas al acabar la cola) */
  | { uid: string; kind: 'remote'; song: Song; auto?: boolean }
  | { uid: string; kind: 'local'; playlist: string; track: LocalTrack }

export type RepeatMode = 'off' | 'one' | 'all'

export interface QueueState {
  items: QueueItem[]
  original: QueueItem[] | null
  pos: number
  shuffle: boolean
  repeat: RepeatMode
}

export const EMPTY_QUEUE: QueueState = {
  items: [],
  original: null,
  pos: -1,
  shuffle: false,
  repeat: 'off',
}

let uidCounter = 0
export function newUid(): string {
  uidCounter += 1
  return `${Date.now().toString(36)}-${uidCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function remoteItem(song: Song): QueueItem {
  return { uid: newUid(), kind: 'remote', song }
}

/** Elemento añadido por la reproducción automática. */
export function autoItem(song: Song): QueueItem {
  return { uid: newUid(), kind: 'remote', song, auto: true }
}

/** videoId de YouTube del elemento (los locales descargados de YouTube también lo tienen). */
export function itemVideoId(item: QueueItem): string {
  return item.kind === 'remote' ? item.song.videoId : item.track.videoId || ''
}

export function localItem(playlist: string, track: LocalTrack): QueueItem {
  return { uid: newUid(), kind: 'local', playlist, track }
}

export function itemKey(item: QueueItem): string {
  return item.kind === 'remote' ? `r:${item.song.videoId}` : `l:${item.playlist}/${item.track.filename}`
}

export function itemTitle(item: QueueItem): string {
  return item.kind === 'remote' ? item.song.title : item.track.tagTitle || item.track.title
}

export function itemSubtitle(item: QueueItem): string {
  return item.kind === 'remote' ? item.song.artist : item.track.artist || item.playlist
}

export function currentItem(state: QueueState): QueueItem | null {
  return state.pos >= 0 && state.pos < state.items.length ? state.items[state.pos] : null
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Coloca `current` primero y baraja el resto. */
function shuffledWithFirst(items: QueueItem[], current: QueueItem | null): QueueItem[] {
  if (!current) return shuffleArray(items)
  return [current, ...shuffleArray(items.filter((i) => i.uid !== current.uid))]
}

/** Reemplaza la cola por `items` empezando en `startIndex` (índice dentro de `items`). */
export function setQueue(state: QueueState, items: QueueItem[], startIndex: number): QueueState {
  if (items.length === 0) return { ...state, items: [], original: null, pos: -1 }
  const start = Math.min(Math.max(startIndex, 0), items.length - 1)
  if (state.shuffle) {
    return { ...state, original: items, items: shuffledWithFirst(items, items[start]), pos: 0 }
  }
  return { ...state, items, original: null, pos: start }
}

export function toggleShuffle(state: QueueState): QueueState {
  const current = currentItem(state)
  if (!state.shuffle) {
    if (state.items.length === 0) return { ...state, shuffle: true }
    return { ...state, shuffle: true, original: state.items, items: shuffledWithFirst(state.items, current), pos: current ? 0 : -1 }
  }
  // Restaurar orden original (incluyendo elementos añadidos con el aleatorio activo, al final)
  const base = state.original ?? state.items
  const present = new Set(state.items.map((i) => i.uid))
  const restored = base.filter((i) => present.has(i.uid))
  const restoredSet = new Set(restored.map((i) => i.uid))
  const extra = state.items.filter((i) => !restoredSet.has(i.uid))
  const items = [...restored, ...extra]
  const pos = current ? items.findIndex((i) => i.uid === current.uid) : -1
  return { ...state, shuffle: false, original: null, items, pos }
}

export function cycleRepeat(state: QueueState): QueueState {
  const order: RepeatMode[] = ['off', 'all', 'one']
  return { ...state, repeat: order[(order.indexOf(state.repeat) + 1) % order.length] }
}

export function hasNext(state: QueueState): boolean {
  if (state.items.length === 0) return false
  return state.repeat === 'all' || state.pos < state.items.length - 1
}

export function hasPrevious(state: QueueState): boolean {
  if (state.items.length === 0) return false
  return state.repeat === 'all' || state.pos > 0
}

/**
 * Avanza. `auto` = fin natural de la canción (respeta repetir-una).
 * Devuelve null si no hay siguiente (fin de la cola).
 */
export function next(state: QueueState, auto: boolean): QueueState | null {
  if (state.items.length === 0) return null
  if (auto && state.repeat === 'one') return { ...state }
  if (state.pos < state.items.length - 1) return { ...state, pos: state.pos + 1 }
  if (state.repeat === 'all') {
    if (state.shuffle) {
      // Nueva vuelta con nuevo orden aleatorio
      return { ...state, items: shuffleArray(state.items), pos: 0 }
    }
    return { ...state, pos: 0 }
  }
  return null
}

/** Elemento que sonará al terminar el actual (sin modificar el estado). */
export function peekNext(state: QueueState): QueueItem | null {
  if (state.items.length === 0) return null
  if (state.repeat === 'one') return currentItem(state)
  if (state.pos < state.items.length - 1) return state.items[state.pos + 1]
  // Con repetir-todo y aleatorio el siguiente orden aún no existe; sin aleatorio vuelve al primero
  if (state.repeat === 'all' && !state.shuffle) return state.items[0]
  return null
}

export function previous(state: QueueState): QueueState | null {
  if (state.items.length === 0) return null
  if (state.pos > 0) return { ...state, pos: state.pos - 1 }
  if (state.repeat === 'all') return { ...state, pos: state.items.length - 1 }
  return null
}

export function jumpTo(state: QueueState, pos: number): QueueState {
  if (pos < 0 || pos >= state.items.length) return state
  return { ...state, pos }
}

/** Inserta justo después de la actual. */
export function playNext(state: QueueState, newItems: QueueItem[]): QueueState {
  if (newItems.length === 0) return state
  const at = state.pos + 1
  const items = [...state.items.slice(0, at), ...newItems, ...state.items.slice(at)]
  const original = state.original ? [...state.original, ...newItems] : null
  return { ...state, items, original, pos: state.pos < 0 ? 0 : state.pos }
}

export function addToQueue(state: QueueState, newItems: QueueItem[]): QueueState {
  if (newItems.length === 0) return state
  const items = [...state.items, ...newItems]
  const original = state.original ? [...state.original, ...newItems] : null
  return { ...state, items, original, pos: state.pos < 0 ? 0 : state.pos }
}

export function removeAt(state: QueueState, pos: number): QueueState {
  if (pos < 0 || pos >= state.items.length) return state
  const removed = state.items[pos]
  const items = state.items.filter((_, i) => i !== pos)
  const original = state.original ? state.original.filter((i) => i.uid !== removed.uid) : null
  let newPos = state.pos
  if (pos < state.pos) newPos -= 1
  if (items.length === 0) newPos = -1
  else if (newPos >= items.length) newPos = items.length - 1
  return { ...state, items, original, pos: newPos }
}

/** Mueve el elemento de `from` a `to` (posiciones en el orden de reproducción). */
export function move(state: QueueState, from: number, to: number): QueueState {
  if (from === to || from < 0 || to < 0 || from >= state.items.length || to >= state.items.length) return state
  const items = state.items.slice()
  const [it] = items.splice(from, 1)
  items.splice(to, 0, it)
  const cur = currentItem(state)
  const pos = cur ? items.findIndex((i) => i.uid === cur.uid) : state.pos
  // Si no hay aleatorio, el orden manual es el nuevo orden original
  return { ...state, items, pos, original: state.shuffle ? state.original : null }
}

/** Vacía la cola salvo la canción actual. */
export function clearUpcoming(state: QueueState): QueueState {
  const cur = currentItem(state)
  if (!cur) return { ...state, items: [], original: null, pos: -1 }
  return { ...state, items: [cur], original: state.shuffle ? [cur] : null, pos: 0 }
}
