import { useRef, type MouseEvent, type PointerEvent } from 'react'
import { angleAt, turnBy } from './skins'

export function useTurn(onTurn: (degrees: number, first: boolean) => void) {
  const drag = useRef<{ angle: number; moved: number } | null>(null)
  const turned = useRef(false)
  const end = () => {
    drag.current = null
  }
  return {
    'data-no-swipe': true,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      turned.current = false
      drag.current = { angle: angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()), moved: 0 }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current
      if (!d) return
      const angle = angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const step = turnBy(d.angle, angle)
      d.angle = angle
      d.moved += step
      const first = !turned.current
      if (first) {
        if (Math.abs(d.moved) < 12) return
        turned.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      onTurn(step, first)
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: () => {
      if (!turned.current) end()
    },
    onClickCapture: (e: MouseEvent) => {
      if (turned.current) e.stopPropagation()
      turned.current = false
    }
  }
}
