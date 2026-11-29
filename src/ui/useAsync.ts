import { DependencyList, useCallback, useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '../services/api'

// Caché en memoria para volver atrás sin esperas: con `cacheKey`, al montar la vista se pinta lo
// último que se cargó (si tiene menos de CACHE_TTL) y se recarga en segundo plano.
const CACHE_TTL = 15 * 60_000
const CACHE_MAX = 60
const cache = new Map<string, { at: number; data: unknown }>()

function cacheGet<T>(key: string | undefined): T | null {
  if (!key) return null
  const hit = cache.get(key)
  if (!hit || Date.now() - hit.at > CACHE_TTL) return null
  return hit.data as T
}

function cacheSet(key: string | undefined, data: unknown): void {
  if (!key) return
  cache.delete(key)
  cache.set(key, { at: Date.now(), data })
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
}

/** Vacía la caché de vistas (p. ej. al cambiar de servidor o de usuario). */
export function clearAsyncCache(): void {
  cache.clear()
}

/**
 * Carga asíncrona con estados de carga/error, cancelación de resultados obsoletos y recarga.
 * `cacheKey` (opcional) identifica los datos para mostrarlos al instante al volver a la vista.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, opts: { enabled?: boolean; cacheKey?: string } = {}) {
  const enabled = opts.enabled ?? true
  const key = opts.cacheKey
  const [data, setDataState] = useState<T | null>(() => (enabled ? cacheGet<T>(key) : null))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled && cacheGet<T>(key) === null)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const keyRef = useRef(key)
  keyRef.current = key

  const run = useCallback((silent = false) => {
    const id = ++seq.current
    const runKey = keyRef.current
    if (!silent) setLoading(true)
    setError(null)
    fnRef.current()
      .then((d) => {
        if (id !== seq.current) return
        setDataState(d)
        cacheSet(runKey, d)
      })
      .catch((e) => { if (id === seq.current && !silent) setError(getErrorMessage(e)) })
      .finally(() => { if (id === seq.current) setLoading(false) })
  }, [])

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    const cached = cacheGet<T>(keyRef.current)
    if (cached !== null) {
      // Lo guardado se ve ya; se refresca sin esqueleto por si ha cambiado
      setDataState(cached)
      setLoading(false)
      run(true)
    } else {
      run()
    }
    const s = seq
    return () => {
      s.current++
    }
  }, [enabled, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps

  const setData = useCallback((value: T | null | ((prev: T | null) => T | null)) => {
    setDataState((prev) => {
      const next = typeof value === 'function' ? (value as (p: T | null) => T | null)(prev) : value
      if (next !== null) cacheSet(keyRef.current, next)
      return next
    })
  }, [])

  const reload = useCallback(() => run(), [run])

  return { data, error, loading, reload, setData }
}
