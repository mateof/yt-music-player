import { DependencyList, useCallback, useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '../services/api'

/** Carga asíncrona con estados de carga/error, cancelación de resultados obsoletos y recarga. */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, opts: { enabled?: boolean } = {}) {
  const enabled = opts.enabled ?? true
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const run = useCallback(() => {
    const id = ++seq.current
    setLoading(true)
    setError(null)
    fnRef.current()
      .then((d) => { if (id === seq.current) setData(d) })
      .catch((e) => { if (id === seq.current) setError(getErrorMessage(e)) })
      .finally(() => { if (id === seq.current) setLoading(false) })
  }, [])

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    run()
    const s = seq
    return () => {
      s.current++
    }
  }, [enabled, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, loading, reload: run, setData }
}
