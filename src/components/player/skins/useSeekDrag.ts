import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'

const RELEASE_EVENTS = ['pointerup', 'pointercancel', 'touchend', 'touchcancel'] as const

export interface SeekInput {
  value: number
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  onPointerDown: () => void
  onTouchStart: () => void
}

export function useSeekDrag(position: number, seek: (seconds: number) => void): SeekInput {
  const [shown, setShown] = useState<{ value: number; dragging: boolean } | null>(null)
  const dragging = useRef(false)
  const target = useRef<number | null>(null)
  const settleTimer = useRef<number | undefined>(undefined)
  const detach = useRef<(() => void) | null>(null)
  const seekRef = useRef(seek)
  useEffect(() => {
    seekRef.current = seek
  }, [seek])

  const start = useCallback(() => {
    if (dragging.current) return
    dragging.current = true
    target.current = null
    window.clearTimeout(settleTimer.current)
    const release = (e: Event) => {
      if (e.type === 'pointercancel' && (e as PointerEvent).pointerType === 'touch') return
      detach.current?.()
      detach.current = null
      dragging.current = false
      const value = target.current
      if (value === null) {
        setShown(null)
        return
      }
      seekRef.current(value)
      setShown({ value, dragging: false })
      settleTimer.current = window.setTimeout(() => {
        target.current = null
        setShown(null)
      }, 1000)
    }
    RELEASE_EVENTS.forEach((name) => window.addEventListener(name, release))
    detach.current = () => RELEASE_EVENTS.forEach((name) => window.removeEventListener(name, release))
  }, [])

  useEffect(
    () => () => {
      window.clearTimeout(settleTimer.current)
      detach.current?.()
    },
    [],
  )

  const onChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value)
    if (!Number.isFinite(value)) return
    if (dragging.current) {
      target.current = value
      setShown({ value, dragging: true })
    } else {
      seekRef.current(value)
    }
  }, [])

  const arrived = !!shown && !shown.dragging && Math.abs(position - shown.value) <= 1.5
  useEffect(() => {
    if (arrived) setShown(null)
  }, [arrived])

  const value = shown && (shown.dragging || Math.abs(position - shown.value) > 1.5) ? shown.value : position
  return { value, onChange, onPointerDown: start, onTouchStart: start }
}
