import { useEffect, useRef, useSyncExternalStore } from 'react'
import { getSongStats, getSongYears, SongStats } from '../../services/api'

/**
 * Datos de las canciones que no vienen en la lista y se piden al servidor solo para las filas que llegan
 * a verse, juntas en una petición (el servidor los guarda: solo la primera vez cuesta):
 * - reproducciones de la comunidad y duración (playlists, episodios de la búsqueda, inicio…);
 * - año de publicación (de los créditos de la canción).
 */
function lazyBatch<V>(fetch: (ids: string[]) => Promise<Record<string, V>>) {
  const values = new Map<string, V | null>()
  const queued = new Set<string>()
  const listeners = new Set<() => void>()
  let timer = 0
  let disabled = false // servidor antiguo sin el endpoint

  const emit = () => listeners.forEach((l) => l())

  async function flush() {
    timer = 0
    const ids = Array.from(queued).slice(0, 100)
    ids.forEach((id) => queued.delete(id))
    if (!ids.length) return
    try {
      const got = await fetch(ids)
      ids.forEach((id) => values.set(id, got[id] ?? null))
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status
      if (status === 404 || status === 405) disabled = true
      ids.forEach((id) => values.delete(id)) // se reintentará al volver a verse
    }
    emit()
    if (queued.size) timer = window.setTimeout(flush, 0)
  }

  return {
    /** Ya pedido (o no se puede pedir): no hace falta vigilar la fila */
    known: (id: string) => disabled || values.has(id),
    request(id: string) {
      if (disabled || values.has(id) || queued.has(id)) return
      queued.add(id)
      values.set(id, null)
      if (!timer) timer = window.setTimeout(flush, 120)
    },
    get: (id: string | null | undefined) => (id ? values.get(id) ?? null : null),
    subscribe(l: () => void) {
      listeners.add(l)
      return () => { listeners.delete(l) }
    },
  }
}

const stats = lazyBatch<SongStats>(getSongStats)
const years = lazyBatch<string>(getSongYears)

let observer: IntersectionObserver | null = null
const pending = new WeakMap<Element, () => void>()

function watch(el: Element, onVisible: () => void) {
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      const cb = pending.get(e.target)
      observer?.unobserve(e.target)
      cb?.()
    }
  }, { rootMargin: '200px 0px' })
  pending.set(el, onVisible)
  observer.observe(el)
  return () => observer?.unobserve(el)
}

/**
 * Reproducciones/duración (`statsId`) y año (`yearId`) de la canción cuando el elemento (ref) se ve.
 * Un id null = ese dato no hace falta.
 */
export function useSongInfo<T extends Element = HTMLDivElement>(statsId: string | null | undefined, yearId: string | null = null) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    const needStats = !!statsId && !stats.known(statsId)
    const needYear = !!yearId && !years.known(yearId)
    if (!el || (!needStats && !needYear)) return
    return watch(el, () => {
      if (needStats) stats.request(statsId!)
      if (needYear) years.request(yearId!)
    })
  }, [statsId, yearId])
  const got = useSyncExternalStore(stats.subscribe, () => stats.get(statsId))
  const year = useSyncExternalStore(years.subscribe, () => years.get(yearId))
  return { ref, views: got?.views ?? null, seconds: got?.durationSeconds ?? null, year }
}

/** Reproducciones y duración de la canción cuando el elemento (ref) se ve. `id` null = no hace falta. */
export function useSongStats<T extends Element = HTMLDivElement>(id: string | null | undefined) {
  return useSongInfo<T>(id)
}

export function useSongSeconds(id: string | null): number | null {
  const seconds = useSyncExternalStore(stats.subscribe, () => stats.get(id))?.durationSeconds ?? null
  useEffect(() => {
    if (!id || seconds) return
    stats.request(id)
    const retry = window.setInterval(() => stats.request(id), 5000)
    return () => window.clearInterval(retry)
  }, [id, seconds])
  return seconds
}

/** Solo canciones de YouTube (no archivos locales ni otras fuentes). */
export function isYouTubeId(id: string | null | undefined): id is string {
  return !!id && /^[A-Za-z0-9_-]{11}$/.test(id)
}
