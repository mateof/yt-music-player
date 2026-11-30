import { useEffect, useRef, useSyncExternalStore } from 'react'
import { getSongStats, SongStats } from '../../services/api'

/**
 * Reproducciones de la comunidad (YouTube) y duración de las canciones que no las traen en la lista
 * (playlists, episodios de la búsqueda, inicio…). Solo se piden las filas que llegan a verse, juntas en
 * una petición; el servidor las guarda, así que solo la primera vez cuesta.
 */
const stats = new Map<string, SongStats | null>()
const queued = new Set<string>()
const listeners = new Set<() => void>()
let timer = 0
let disabled = false // servidor antiguo sin /api/songs/stats

function emit() {
  listeners.forEach((l) => l())
}

async function flush() {
  timer = 0
  const ids = Array.from(queued).slice(0, 100)
  ids.forEach((id) => queued.delete(id))
  if (!ids.length) return
  try {
    const got = await getSongStats(ids)
    ids.forEach((id) => stats.set(id, got[id] ?? null))
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    if (status === 404 || status === 405) disabled = true
    ids.forEach((id) => stats.delete(id)) // se reintentará al volver a verse
  }
  emit()
  if (queued.size) timer = window.setTimeout(flush, 0)
}

function request(id: string) {
  if (disabled || stats.has(id) || queued.has(id)) return
  queued.add(id)
  stats.set(id, null)
  if (!timer) timer = window.setTimeout(flush, 120)
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

let observer: IntersectionObserver | null = null
const pending = new WeakMap<Element, string>()

function watch(el: Element, id: string) {
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      const vid = pending.get(e.target)
      observer?.unobserve(e.target)
      if (vid) request(vid)
    }
  }, { rootMargin: '200px 0px' })
  pending.set(el, id)
  observer.observe(el)
  return () => observer?.unobserve(el)
}

/** Reproducciones y duración de la canción cuando el elemento (ref) se ve. `id` null = no hace falta. */
export function useSongStats<T extends Element = HTMLDivElement>(id: string | null | undefined) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!id || !el || disabled || stats.has(id)) return
    return watch(el, id)
  }, [id])
  const got = useSyncExternalStore(subscribe, () => (id ? stats.get(id) ?? null : null))
  return { ref, views: got?.views ?? null, seconds: got?.durationSeconds ?? null }
}

/** Solo canciones de YouTube (no archivos locales ni otras fuentes). */
export function isYouTubeId(id: string | null | undefined): id is string {
  return !!id && /^[A-Za-z0-9_-]{11}$/.test(id)
}
