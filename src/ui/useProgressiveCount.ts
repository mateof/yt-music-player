import { useEffect, useState } from 'react'

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  cancelIdleCallback?: (id: number) => void
}

/**
 * Cuántos elementos de una lista larga pintar ya: primero los que se ven (`first`) y el resto
 * por tandas cuando el navegador queda libre. Así abrir una playlist de cientos de canciones no
 * bloquea la transición; en menos de un segundo está entera (búsqueda en página, volver atrás
 * a una posición profunda, etc. siguen funcionando).
 */
export function useProgressiveCount(total: number, first = 30, step = 60): number {
  const [count, setCount] = useState(() => Math.min(total, first))
  useEffect(() => {
    if (count >= total) return
    const w = window as IdleWindow
    const grow = () => setCount((c) => Math.min(total, c + step))
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(grow, { timeout: 150 })
      return () => w.cancelIdleCallback?.(id)
    }
    const id = window.setTimeout(grow, 16)
    return () => window.clearTimeout(id)
  }, [count, total, step])
  return Math.min(count, total)
}
