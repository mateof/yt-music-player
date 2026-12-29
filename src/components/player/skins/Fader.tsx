import { useRef, type CSSProperties, type PointerEvent } from 'react'
import './fader.css'

interface FaderProps {
  value: number
  min: number
  max: number
  step: number
  label: string
  valueText: string
  maxAt: 'top' | 'bottom'
  onChange: (value: number) => void
  className: string
}

export function Fader({ value, min, max, step, label, valueText, maxAt, onChange, className }: FaderProps) {
  const cap = useRef<HTMLSpanElement>(null)
  const grip = useRef<number | null>(null)
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)))
  const fromTop = maxAt === 'bottom' ? ratio : 1 - ratio

  const moveTo = (e: PointerEvent<HTMLDivElement>) => {
    if (grip.current === null || !cap.current) return
    const box = e.currentTarget.getBoundingClientRect()
    const capHeight = cap.current.offsetHeight
    const top = (e.clientY - grip.current - box.top - capHeight / 2) / Math.max(1, box.height - capHeight)
    const wanted = Math.min(1, Math.max(0, maxAt === 'bottom' ? top : 1 - top))
    const next = min + Math.round((wanted * (max - min)) / step) * step
    if (Math.abs(next - value) > step / 2) onChange(next)
  }
  const release = () => {
    grip.current = null
  }

  return (
    <div
      className={`fader ${className}`}
      style={{ '--from-top': fromTop } as CSSProperties}
      data-no-swipe
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== 0 || !cap.current) return
        const box = cap.current.getBoundingClientRect()
        const onCap = e.clientY >= box.top && e.clientY <= box.bottom
        grip.current = onCap ? e.clientY - (box.top + box.height / 2) : 0
        e.currentTarget.setPointerCapture(e.pointerId)
        moveTo(e)
      }}
      onPointerMove={moveTo}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuetext={valueText}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <span className="fader-slot" aria-hidden />
      <span ref={cap} className="fader-cap" aria-hidden />
    </div>
  )
}
