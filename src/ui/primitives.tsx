import { ReactNode, useEffect, useId, useLayoutEffect, useRef, useState, ImgHTMLAttributes, InputHTMLAttributes, forwardRef, CSSProperties } from 'react'
import { Music2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSwipe } from './useSwipe'

// ================= Dialog (modal nativo) =================

interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** Hoja inferior en móvil */
  sheet?: boolean
  wide?: boolean
  /** Evitar cierre al hacer clic fuera (formularios con cambios) */
  dismissible?: boolean
}

/**
 * <dialog> nativo abierto con showModal(): el navegador aporta foco, inert, Esc y top layer.
 * closedby="any" permite cerrarlo al pulsar fuera (con fallback donde no existe).
 */
export function Dialog({ open, onClose, title, description, children, footer, sheet = true, wide = false, dismissible = true }: DialogProps) {
  const { t } = useTranslation('common')
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  // Deslizar hacia abajo (con el contenido arriba del todo) cierra, como una hoja inferior
  const swipe = useSwipe<HTMLDivElement>({ onSwipeDown: () => ref.current?.close(), feedback: 'down', enabled: open && dismissible })

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCloseEv = () => onCloseRef.current()
    d.addEventListener('close', onCloseEv)
    // Fallback de cierre al pulsar fuera donde no hay `closedby`
    let pressedOutside = false
    const outside = (e: PointerEvent) => {
      const r = d.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const down = (e: PointerEvent) => { pressedOutside = outside(e) }
    const up = (e: PointerEvent) => { if (dismissible && pressedOutside && outside(e)) d.close() }
    const needsFallback = !('closedBy' in HTMLDialogElement.prototype)
    if (needsFallback) {
      d.addEventListener('pointerdown', down)
      d.addEventListener('pointerup', up)
    }
    return () => {
      d.removeEventListener('close', onCloseEv)
      if (needsFallback) {
        d.removeEventListener('pointerdown', down)
        d.removeEventListener('pointerup', up)
      }
    }
  }, [dismissible])

  return (
    <dialog
      ref={ref}
      className={`modal ${sheet ? 'sheet' : ''} ${wide ? 'sm:w-[min(48rem,calc(100vw-2rem))]' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      closedby={dismissible ? 'any' : 'closerequest'}
    >
      {open && (
        <div ref={swipe} className="flex flex-col max-h-[inherit]">
          <div className="flex items-start gap-3 px-5 sm:px-6 pt-5 pb-3">
            <div className="min-w-0 flex-1">
              <h1 id={titleId} className="text-lg sm:text-xl font-bold">{title}</h1>
              {description && <p id={descId} className="text-sm text-muted mt-1">{description}</p>}
            </div>
            <button type="button" className="icon-btn icon-btn-sm -mr-1" onClick={() => ref.current?.close()} aria-label={t('actions.close')}>
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div className="px-5 sm:px-6 pb-5 overflow-y-auto overscroll-contain">{children}</div>
          {footer && <div className="px-5 sm:px-6 py-4 border-t border-line/60 flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}

// ================= Menú (popover) =================

interface MenuProps {
  /** Contenido del botón disparador */
  trigger: ReactNode
  label: string
  children: ReactNode | ((close: () => void) => ReactNode)
  className?: string
  triggerClassName?: string
}

const ANCHOR_CSS = typeof CSS !== 'undefined' && CSS.supports?.('position-area: block-end')

/**
 * Coloca el menú junto a su botón cuando el navegador no tiene posicionamiento por ancla
 * (Firefox, Safari y WebView antiguos): debajo y alineado a la derecha del botón, encima si
 * no cabe, y siempre dentro de la pantalla. Sin esto el menú se abría fuera de la vista.
 */
function placeMenu(menu: HTMLElement, trigger: HTMLElement): void {
  const gap = 6
  const pad = 8
  const t = trigger.getBoundingClientRect()
  const m = menu.getBoundingClientRect()
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  let left = t.right - m.width
  if (left < pad) left = Math.min(t.left, vw - m.width - pad)
  left = Math.max(pad, Math.min(left, vw - m.width - pad))
  let top = t.bottom + gap
  if (top + m.height > vh - pad && t.top - gap - m.height >= pad) top = t.top - gap - m.height
  top = Math.max(pad, Math.min(top, vh - m.height - pad))
  menu.style.position = 'fixed'
  menu.style.inset = 'auto'
  menu.style.left = `${Math.round(left)}px`
  menu.style.top = `${Math.round(top)}px`
}

/** Menú con el atributo popover: cierre al pulsar fuera, Esc y top layer nativos. */
export function Menu({ trigger, label, children, className = '', triggerClassName = 'icon-btn' }: MenuProps) {
  const id = useId().replace(/:/g, '')
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = () => ref.current?.hidePopover?.()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onToggle = (e: Event) => setOpen((e as ToggleEvent).newState === 'open')
    el.addEventListener('toggle', onToggle)
    return () => el.removeEventListener('toggle', onToggle)
  }, [])

  // Sin anclaje CSS: colocar a mano al abrir (ya con el contenido pintado) y al redimensionar
  useLayoutEffect(() => {
    const el = ref.current
    const btn = triggerRef.current
    if (ANCHOR_CSS || !open || !el || !btn) return
    const place = () => placeMenu(el, btn)
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])

  // Navegación con flechas entre elementos del menú
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"]:not([disabled])') ?? [])
    if (!items.length) return
    e.preventDefault()
    const idx = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length
    items[next].focus()
  }

  return (
    <>
      <button ref={triggerRef} type="button" popovertarget={id} className={triggerClassName} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}>
        {trigger}
      </button>
      <div id={id} ref={ref} popover="auto" role="menu" aria-label={label} className={`menu ${className}`} onKeyDown={onKeyDown}>
        {open && (typeof children === 'function' ? children(close) : children)}
      </div>
    </>
  )
}

export function MenuItem({ icon, children, onClick, danger, checked, disabled }: { icon?: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean; checked?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      disabled={disabled}
      className={`menu-item ${danger ? 'text-danger' : ''} disabled:opacity-40`}
      onClick={onClick}
    >
      {icon && <span className="text-muted [&>svg]:size-4" aria-hidden>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
    </button>
  )
}

export function MenuSeparator() {
  return <div className="menu-sep" role="separator" />
}

// ================= Slider =================

interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (v: number) => void
  label: string
  valueText?: string
  accent?: boolean
  vertical?: boolean
  /** Valor hasta el que hay contenido descargado (se pinta más claro tras el progreso) */
  buffered?: number
}

let verticalRangeSupport: boolean | null = null

/**
 * ¿Dibuja el navegador un <input type="range"> en vertical con writing-mode? (Chrome 124+,
 * Safari 17.4+, Firefox 120+). Los WebView de Android sin actualizar lo pintan en horizontal.
 */
function supportsVerticalRange(): boolean {
  if (verticalRangeSupport !== null) return verticalRangeSupport
  if (typeof document === 'undefined' || !document.body) return true
  const probe = document.createElement('input')
  probe.type = 'range'
  probe.style.cssText = 'position:absolute;visibility:hidden;writing-mode:vertical-lr;inline-size:100px;block-size:10px;padding:0;margin:0'
  document.body.appendChild(probe)
  const r = probe.getBoundingClientRect()
  probe.remove()
  verticalRangeSupport = r.height > r.width
  return verticalRangeSupport
}

/** <input type="range"> nativo estilizado; sincroniza --control-value para el relleno en WebKit. */
export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  { value, min = 0, max = 100, step = 1, onChange, label, valueText, accent, vertical, buffered, className = '', style, ...rest },
  ref
) {
  const css = {
    ...(style || {}), '--attr-min': min, '--attr-max': max, '--control-value': value,
    ...(buffered !== undefined ? { '--control-buffer': Math.min(Math.max(buffered, min), max) } : {}),
  } as CSSProperties
  const rotated = vertical && !supportsVerticalRange()
  const input = (
    <input
      ref={ref}
      type="range"
      className={`slider ${accent ? 'slider-accent' : ''} ${vertical ? 'vertical' : ''} ${rotated ? 'rotated' : ''} ${className}`}
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      aria-valuetext={valueText}
      aria-orientation={vertical ? 'vertical' : undefined}
      style={css}
      onChange={(e) => onChange(Number(e.target.value))}
      {...rest}
    />
  )
  // Sin soporte: deslizador horizontal girado 90° dentro de una caja con las medidas del vertical
  return rotated ? <span className="slider-rotated-box">{input}</span> : input
})

// ================= Switch =================

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  const id = useId()
  return (
    <div className={`flex items-start justify-between gap-4 py-3 ${disabled ? 'opacity-50' : ''}`}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium text-fg">{label}</span>
        {description && <span className="block text-xs text-muted mt-0.5">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative shrink-0 mt-0.5 h-6 w-11 rounded-full transition-colors duration-200 ${checked ? 'bg-accent' : 'bg-fg/20'}`}
      >
        <span
          aria-hidden
          className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-[translate] duration-200 ease-out ${checked ? 'translate-x-5' : ''}`}
        />
      </button>
    </div>
  )
}

// ================= Carátula =================

interface CoverProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string | null | undefined
  size?: number
  rounded?: string
  priority?: boolean
  icon?: ReactNode
}

/** Miniatura de vídeo 4:3 de YouTube con el vídeo 16:9 en el centro y franjas negras arriba y abajo. */
export function letterboxed(src: string): boolean {
  return /i\.ytimg\.com\/vi(_webp)?\/[^/]+\/(hqdefault|sddefault|0)\.(jpg|webp)/.test(src)
}

/** Imagen con dimensiones explícitas (evita CLS), carga diferida y placeholder. */
export function Cover({ src, size = 160, rounded = 'rounded-xl', priority = false, icon, className = '', alt = '', ...rest }: CoverProps) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  if (!src || failed) {
    return (
      <div className={`grid place-items-center bg-surface2 text-subtle aspect-square ${rounded} ${className}`} aria-hidden>
        {icon ?? <Music2 className="size-1/3 max-w-10" />}
      </div>
    )
  }
  const img = (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={letterboxed(src) ? 'block size-full object-cover scale-[1.34]' : `object-cover aspect-square bg-surface2 ${rounded} ${className}`}
      {...rest}
    />
  )
  // Miniaturas 4:3 de vídeos de YouTube (hqdefault/sddefault/0.jpg) con franjas negras: recortarlas
  // en un contenedor cuadrado que no dependa de las proporciones de la imagen
  if (letterboxed(src)) {
    return <span className={`block overflow-hidden aspect-square bg-black ${rounded} ${className}`}>{img}</span>
  }
  return img
}

// ================= Skeletons =================

export function SkeletonRows({ count = 8 }: { count?: number }) {
  const { t } = useTranslation('common')
  return (
    <div className="space-y-2" aria-busy="true" aria-label={t('states.loading')}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 p-2">
          <div className="skeleton size-12 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/3" />
            <div className="skeleton h-3 w-1/3" />
          </div>
          <div className="skeleton h-3 w-10" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonCards({ count = 6 }: { count?: number }) {
  const { t } = useTranslation('common')
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4" aria-busy="true" aria-label={t('states.loading')}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="skeleton aspect-square rounded-2xl" />
          <div className="skeleton h-3.5 w-3/4" />
          <div className="skeleton h-3 w-1/2" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonHero() {
  const { t } = useTranslation('common')
  return (
    <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-end mb-8" aria-busy="true" aria-label={t('states.loading')}>
      <div className="skeleton size-48 rounded-3xl" />
      <div className="flex-1 w-full space-y-3">
        <div className="skeleton h-3 w-20" />
        <div className="skeleton h-9 w-2/3" />
        <div className="skeleton h-3.5 w-1/3" />
        <div className="flex gap-2 pt-2"><div className="skeleton h-10 w-32 rounded-full" /><div className="skeleton h-10 w-10 rounded-full" /></div>
      </div>
    </div>
  )
}

/** Indicador de actividad accesible (respeta reduced motion). */
export function Spinner({ className = 'size-5', label }: { className?: string; label?: string }) {
  const { t } = useTranslation('common')
  return (
    <svg className={`spin text-accent ${className}`} viewBox="0 0 24 24" role="img" aria-label={label ?? t('states.loading')}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

// ================= Estados vacíos / error =================

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-16 px-6">
      {icon && <div className="grid place-items-center size-16 rounded-3xl bg-surface2 text-muted mb-4 [&>svg]:size-7" aria-hidden>{icon}</div>}
      <h2 className="text-lg font-bold">{title}</h2>
      {children && <div className="text-sm text-muted mt-1.5 max-w-md">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorBox({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const { t } = useTranslation('common')
  return (
    <div role="alert" className="rounded-2xl border border-danger/40 bg-danger/10 text-fg p-4 text-sm flex items-center gap-3">
      <span className="flex-1">{children}</span>
      {onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>{t('actions.retry')}</button>}
    </div>
  )
}

// ================= Cabecera de página =================

export function PageTitle({ children, eyebrow, actions, subtitle }: { children: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent mb-1">{eyebrow}</p>}
        <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-4xl font-extrabold outline-none">{children}</h1>
        {subtitle && <p className="text-sm text-muted mt-1.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-10 ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Copia texto al portapapeles y devuelve si lo consiguió. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
