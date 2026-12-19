import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ToastItem, dismissToast, subscribeToasts } from './toast'
import { useModalHost } from './useModalHost'

/**
 * Toasts con popover="manual" (no se cierran al interactuar con la página), en una
 * región con nombre accesible. Se anuncian con ariaNotify() o, si no existe, con una
 * región viva que ya está en el DOM desde el inicio.
 */
export function Toaster() {
  const { t: tr } = useTranslation('common')
  const [items, setItems] = useState<ToastItem[]>([])
  const liveRef = useRef<HTMLDivElement>(null)
  const announced = useRef(new Set<number>())

  useEffect(() => subscribeToasts(setItems), [])
  // Con un diálogo modal abierto (p. ej. «Ahora suena»), dentro de él: si no, sus botones no responden
  const host = useModalHost(items.length > 0)
  const views = items.map((t, i) => <ToastView key={t.id} item={t} index={items.length - 1 - i} />)

  useEffect(() => {
    for (const t of items) {
      if (announced.current.has(t.id)) continue
      announced.current.add(t.id)
      const text = t.action ? tr('toast.withActions', { message: t.message }) : t.message
      if (typeof document.ariaNotify === 'function') {
        document.ariaNotify(text, { priority: t.kind === 'error' ? 'high' : 'normal' })
      } else if (liveRef.current) {
        liveRef.current.textContent = ''
        window.setTimeout(() => {
          if (liveRef.current) liveRef.current.textContent = text
        }, 50)
      }
    }
  }, [items, tr])

  return (
    <div role="region" aria-label={tr('toast.region')}>
      <p className="sr-only">{tr('toast.heading')}</p>
      <div ref={liveRef} aria-live="polite" className="sr-only" />
      {host ? createPortal(views, host) : views}
    </div>
  )
}

function ToastView({ item, index }: { item: ToastItem; index: number }) {
  const { t } = useTranslation('common')
  const ref = useRef<HTMLDivElement>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    try {
      el.showPopover?.()
    } catch {
      // ya abierto
    }
    return () => {
      try {
        el.hidePopover?.()
      } catch {
        // ignorar
      }
    }
  }, [])

  // Cierre automático, en pausa mientras el foco o el puntero están dentro del toast
  const schedule = () => {
    if (!item.timeout) return
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (ref.current?.matches(':focus-within, :hover')) return schedule()
      dismissToast(item.id)
    }, item.timeout)
  }
  // También cuando se repite el mismo aviso (count): vuelve a contar desde cero
  useEffect(() => {
    schedule()
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [item.count]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    // Si el foco estaba en este toast, devolverlo a la página
    const hadFocus = ref.current?.contains(document.activeElement)
    dismissToast(item.id, true)
    if (hadFocus) (document.getElementById('main-heading') as HTMLElement | null)?.focus({ preventScroll: true })
  }

  const Icon = item.kind === 'error' ? TriangleAlert : item.kind === 'success' ? CheckCircle2 : Info
  const tone = item.kind === 'error' ? 'text-danger' : item.kind === 'success' ? 'text-success' : 'text-accent'

  return (
    <div ref={ref} popover="manual" className="toast" style={{ ['--toast-index' as string]: index }}>
      <Icon className={`size-5 shrink-0 ${tone}`} aria-hidden />
      <p className="flex-1 min-w-0 break-words">
        {item.message}
        {item.count > 1 && (
          <>
            <span className="ml-2 rounded-full bg-surface2 px-1.5 py-0.5 text-xs font-semibold text-muted tabular-nums" aria-hidden>×{item.count}</span>
            <span className="sr-only"> {t('toast.repeated', { count: item.count })}</span>
          </>
        )}
      </p>
      {item.action && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { item.action?.onClick(); close() }}>
          {item.action.label}
        </button>
      )}
      <button type="button" className="icon-btn icon-btn-sm" onClick={close} aria-label={t('toast.close')}>
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
