import { useEffect, useRef, useState } from 'react'

export interface SwipeOptions {
  onSwipeUp?: () => void
  onSwipeDown?: () => void
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  /**
   * Respuesta visual mientras se arrastra: 'x' desplaza el elemento en horizontal,
   * 'down' lo baja al deslizar hacia abajo (para cerrar). Sin feedback por defecto.
   */
  feedback?: 'x' | 'down'
  /** Distancia mínima (px) para contar como gesto */
  threshold?: number
  enabled?: boolean
}

// Controles con gestos propios o en los que se escribe/arrastra
const IGNORE = 'input, textarea, select, [contenteditable="true"], [data-no-swipe]'
const AXIS_LOCK = 10
const FAST = 0.45 // px/ms: un deslizamiento rápido cuenta aunque sea más corto

function scrollState(target: Element, root: HTMLElement) {
  let atTop = true
  let atBottom = true
  let scrollsX = false
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el instanceof HTMLElement) {
      const cs = getComputedStyle(el)
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        if (el.scrollTop > 1) atTop = false
        if (el.scrollTop + el.clientHeight < el.scrollHeight - 1) atBottom = false
      }
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) scrollsX = true
    }
    if (el === root) break
  }
  return { atTop, atBottom, scrollsX }
}

/**
 * Gestos de deslizar con el dedo (eventos táctiles: siguen llegando aunque el navegador
 * desplace la página, a diferencia de los pointer events).
 *
 * - Solo se desliza en vertical si los contenedores con scroll bajo el dedo ya están en
 *   el borde (arriba para bajar, abajo para subir), así no se pelea con el scroll normal.
 * - Se puede anidar: un elemento con gestos dentro de otro se queda con los ejes que
 *   maneja y deja pasar el resto al de fuera.
 *
 * Devuelve un callback ref para el elemento que recibe los gestos.
 */
export function useSwipe<T extends HTMLElement = HTMLElement>(opts: SwipeOptions) {
  const [el, setEl] = useState<T | null>(null)
  const optsRef = useRef(opts)
  optsRef.current = opts
  const hasX = !!(opts.onSwipeLeft || opts.onSwipeRight)
  const hasY = !!(opts.onSwipeUp || opts.onSwipeDown)
  const enabled = opts.enabled ?? true

  useEffect(() => {
    if (!el || !enabled) return
    el.dataset.swipeRoot = ''
    if (hasX) el.dataset.swipeX = ''
    if (hasY) el.dataset.swipeY = ''

    let start: { x: number; y: number; t: number; target: Element; atTop: boolean; atBottom: boolean; scrollsX: boolean } | null = null
    let axis: 'x' | 'y' | null = null
    let dragged = false

    const resetVisual = (animate: boolean) => {
      if (!dragged) return
      dragged = false
      el.style.transition = animate ? 'transform 220ms cubic-bezier(.2,.8,.2,1), opacity 220ms' : ''
      el.style.transform = ''
      el.style.opacity = ''
      if (animate) window.setTimeout(() => { el.style.transition = '' }, 240)
    }

    // ¿Hay un elemento con gestos más interior que se queda con este eje?
    // Se miran todos los que hay entre el dedo y este, no solo el más cercano: la hoja de la cola
    // (vertical) contiene el panel de pestañas (horizontal) y bajarla cerraba también el reproductor.
    const claimedInside = (target: Element, a: 'x' | 'y') => {
      const key = a === 'x' ? 'swipeX' : 'swipeY'
      for (let inner = target.closest<HTMLElement>('[data-swipe-root]'); inner && inner !== el; inner = inner.parentElement?.closest<HTMLElement>('[data-swipe-root]') ?? null) {
        if (el.contains(inner) && key in inner.dataset) return true
      }
      return false
    }

    const onStart = (e: TouchEvent) => {
      start = null
      axis = null
      if (e.touches.length !== 1) return
      const target = e.target as Element
      if (target.closest(IGNORE)) return
      // Un diálogo o menú abierto encima (aunque esté dentro en el DOM) no mueve lo de debajo
      const layer = target.closest('dialog, [popover]')
      if (layer && layer !== el.closest('dialog, [popover]')) return
      const t = e.touches[0]
      start = { x: t.clientX, y: t.clientY, t: performance.now(), target, ...scrollState(target, el) }
    }

    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - start.x
      const dy = t.clientY - start.y
      const o = optsRef.current
      if (!axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK) return
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        const ok = axis === 'x'
          ? (o.onSwipeLeft || o.onSwipeRight) && !start.scrollsX && !claimedInside(start.target, 'x')
          : ((dy > 0 && o.onSwipeDown && start.atTop) || (dy < 0 && o.onSwipeUp && start.atBottom)) && !claimedInside(start.target, 'y')
        if (!ok) { start = null; return }
      }
      if (o.feedback === 'x' && axis === 'x') {
        dragged = true
        el.style.transition = ''
        el.style.transform = `translateX(${dx * 0.6}px)`
        el.style.opacity = String(Math.max(0.4, 1 - Math.abs(dx) / 400))
      } else if (o.feedback === 'down' && axis === 'y' && o.onSwipeDown) {
        dragged = true
        el.style.transition = ''
        el.style.transform = `translateY(${Math.max(0, dy) * 0.7}px)`
      }
    }

    const onEnd = (e: TouchEvent) => {
      const s = start
      const a = axis
      start = null
      axis = null
      if (!s || !a) { resetVisual(true); return }
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      const dist = a === 'x' ? dx : dy
      const off = a === 'x' ? dy : dx
      const speed = Math.abs(dist) / Math.max(1, performance.now() - s.t)
      const threshold = optsRef.current.threshold ?? 70
      const passed = Math.abs(dist) > Math.abs(off) * 1.2 && (Math.abs(dist) >= threshold || (Math.abs(dist) >= 30 && speed >= FAST))
      resetVisual(true)
      if (!passed) return
      const o = optsRef.current
      const fn = a === 'x' ? (dx < 0 ? o.onSwipeLeft : o.onSwipeRight) : dy < 0 ? (s.atBottom ? o.onSwipeUp : undefined) : s.atTop ? o.onSwipeDown : undefined
      fn?.()
    }

    const onCancel = () => {
      start = null
      axis = null
      resetVisual(true)
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: true })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
      delete el.dataset.swipeRoot
      delete el.dataset.swipeX
      delete el.dataset.swipeY
      resetVisual(false)
    }
  }, [el, enabled, hasX, hasY])

  return setEl
}
