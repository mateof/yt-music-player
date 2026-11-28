import { AnchorHTMLAttributes, MouseEvent, forwardRef, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { NavigateOptions, To, useHref, useLocation, useNavigate } from 'react-router-dom'

/** Ejecuta una actualización del DOM dentro de una View Transition (si el navegador la soporta). */
export function withViewTransition(update: () => void): Promise<void> {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const effectsOff = document.documentElement.dataset.effects === 'off'
  if (!document.startViewTransition || reduce || effectsOff) {
    update()
    return Promise.resolve()
  }
  const t = document.startViewTransition(() => {
    flushSync(update)
  })
  return t.finished.catch(() => undefined)
}

/** navigate() con View Transition y foco en el encabezado de la nueva vista. */
export function useTransitionNavigate() {
  const navigate = useNavigate()
  return useCallback((to: To | number, opts?: NavigateOptions) => {
    withViewTransition(() => {
      if (typeof to === 'number') navigate(to)
      else navigate(to, opts)
    }).then(() => {
      // Mover el foco al encabezado para lectores de pantalla y teclado
      requestAnimationFrame(() => document.getElementById('main-heading')?.focus({ preventScroll: true }))
    })
  }, [navigate])
}

interface TLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  replace?: boolean
}

/** Enlace interno con View Transition. Mantiene el comportamiento nativo con Ctrl/⌘/clic central. */
export const TLink = forwardRef<HTMLAnchorElement, TLinkProps>(function TLink({ to, replace, onClick, ...rest }, ref) {
  const href = useHref(to)
  const go = useTransitionNavigate()
  const location = useLocation()
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (`${location.pathname}${location.search}` === to) return
    go(to, { replace })
  }
  return <a ref={ref} href={href} onClick={handle} {...rest} />
})
