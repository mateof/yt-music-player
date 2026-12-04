import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'

// Controles con acción propia: mantenerlos pulsados no cuenta
const IGNORE = 'input, textarea, select, [data-no-hold], [data-no-swipe], [aria-haspopup]'
const HOLD_MS = 450
const MOVE_TOLERANCE = 10

/**
 * Mantener pulsado (táctil): `onStart` a los ~0,45 s sin mover el dedo y `onEnd` al soltar.
 * - Moverse antes de tiempo (scroll) lo cancela; una vez empezado, se bloquea el scroll hasta soltar.
 * - El toque que lo activa no hace clic (no reproduce la canción) ni abre el menú del sistema.
 * Con ratón no hace nada (está el menú ⋯). Devuelve props para el elemento.
 */
export function useHold<T extends HTMLElement = HTMLElement>(onStart: (() => void) | null, onEnd: () => void) {
  const press = useRef<{ timer: number; x: number; y: number; el: T } | null>(null)
  const held = useRef(false)
  const swallowClick = useRef(false)
  const endRef = useRef(onEnd)
  endRef.current = onEnd

  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer)
    if (held.current) endRef.current()
  }, [])

  if (!onStart) return {}

  const blockScroll = (e: TouchEvent) => { if (e.cancelable) e.preventDefault() }

  const finish = () => {
    if (press.current) {
      window.clearTimeout(press.current.timer)
      delete press.current.el.dataset.pressing
      press.current = null
    }
    document.removeEventListener('touchmove', blockScroll)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', cancelled)
    window.removeEventListener('touchend', finish)
    window.removeEventListener('touchcancel', finish)
    if (held.current) {
      held.current = false
      // El clic que sigue a soltar no debe reproducir la canción
      window.setTimeout(() => { swallowClick.current = false }, 400)
      endRef.current()
    }
  }

  // Antes de empezar, un pointercancel es que el navegador se queda el gesto (scroll): se cancela.
  // Ya empezada la muestra, Android puede mandarlo igualmente (p. ej. al intentar arrastrar el enlace
  // o la imagen de una tarjeta): se ignora y se espera a que el dedo se levante (touchend).
  function cancelled() {
    if (!held.current) finish()
  }

  return {
    'data-hold': '',
    onPointerDown: (e: ReactPointerEvent<T>) => {
      if (e.pointerType === 'mouse' || !e.isPrimary || (e.target as Element).closest(IGNORE)) return
      finish()
      const el = e.currentTarget
      el.dataset.pressing = ''
      swallowClick.current = false
      press.current = {
        el, x: e.clientX, y: e.clientY,
        timer: window.setTimeout(() => {
          held.current = true
          swallowClick.current = true
          // Sin scroll mientras se mantiene: un pequeño movimiento del dedo no corta la muestra
          document.addEventListener('touchmove', blockScroll, { passive: false })
          navigator.vibrate?.(15)
          onStart()
        }, HOLD_MS),
      }
      window.addEventListener('pointerup', finish)
      window.addEventListener('pointercancel', cancelled)
      window.addEventListener('touchend', finish)
      window.addEventListener('touchcancel', finish)
    },
    onPointerMove: (e: ReactPointerEvent<T>) => {
      const p = press.current
      if (p && !held.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_TOLERANCE) finish()
    },
    onContextMenu: (e: ReactMouseEvent<T>) => { if (press.current || held.current) e.preventDefault() },
    // Las tarjetas son enlaces con imagen: al mantener pulsado, Android empezaba a arrastrarlos
    onDragStart: (e: ReactMouseEvent<T>) => { if (press.current || held.current) e.preventDefault() },
    onClickCapture: (e: ReactMouseEvent<T>) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
