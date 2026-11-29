import { AnchorHTMLAttributes, MouseEvent, forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { NavigateOptions, To, useHref, useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/** Ejecuta una actualización del DOM dentro de una View Transition (si el navegador la soporta). */
/**
 * Pantallas táctiles (móvil, tablet): sin View Transitions. Capturan la página entera antes y
 * después del cambio y, en estos dispositivos, eso duplicaba el trabajo de estilos y retrasaba
 * la respuesta al toque. En su lugar, una animación de entrada ligera (useRouteEnterAnimation).
 */
export function isLightMotion(): boolean {
  return window.matchMedia('(pointer: coarse)').matches
}

function motionAllowed(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.effects !== 'off'
}

export function withViewTransition(update: () => void): Promise<void> {
  if (!document.startViewTransition || !motionAllowed() || isLightMotion()) {
    update()
    return Promise.resolve()
  }
  const t = document.startViewTransition(() => {
    flushSync(update)
  })
  return t.finished.catch(() => undefined)
}

/**
 * Entrada suave de cada pantalla en dispositivos táctiles (donde no hay View Transition):
 * solo opacidad y desplazamiento, que el compositor anima sin recalcular nada.
 * Va dentro del router (en AppShell).
 */
export function useRouteEnterAnimation(): void {
  const location = useLocation()
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!isLightMotion() || !motionAllowed()) return
    const main = document.getElementById('main')
    main?.animate?.(
      [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' },
    )
  }, [location.key])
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

/**
 * Pantalla «padre» de una ruta para el botón Atrás cuando no hay historial dentro de la app
 * (enlace directo, recarga). null = es una pantalla principal y no lleva botón.
 */
export function parentOf(pathname: string, search: string): string | null {
  const q = new URLSearchParams(search)
  if (pathname === '/search') return q.get('q') ? '/search' : null
  if (['/', '/explore', '/library', '/podcasts'].includes(pathname)) return null
  if (pathname.startsWith('/mood/')) return '/explore'
  if (pathname.startsWith('/library/')) return '/library'
  if (pathname.startsWith('/podcast/') || pathname.startsWith('/channel/')) return '/podcasts'
  if (pathname.startsWith('/local/')) return '/local'
  return '/'
}

/** Botón Atrás: vuelve a la pantalla anterior de la app o, si no la hay, a la pantalla padre. */
export function useBack(): { visible: boolean; goBack: () => void } {
  const location = useLocation()
  const go = useTransitionNavigate()
  const parent = parentOf(location.pathname, location.search)
  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) go(-1)
    else if (parent) go(parent, { replace: true })
  }, [go, parent])
  return { visible: parent !== null, goBack }
}

// ---- Botón Atrás del sistema (app Android) ----
// La actividad nativa pregunta a window.__ytmpBack() antes de nada: si devuelve true, la web lo
// ha gestionado (cerrar un diálogo o un menú, o volver de pantalla); si no, la app pasa a
// segundo plano (la música sigue sonando).
const overlayStack: Array<{ close: () => void }> = []

/** Mientras `active`, el botón Atrás del sistema ejecuta `close` (menús que no son <dialog>). */
export function useBackHandler(active: boolean, close: () => void): void {
  useEffect(() => {
    if (!active) return
    const entry = { close }
    overlayStack.push(entry)
    return () => {
      const i = overlayStack.indexOf(entry)
      if (i >= 0) overlayStack.splice(i, 1)
    }
  }, [active, close])
}

function closeTopDialog(): boolean {
  const open = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]'))
  const top = open[open.length - 1]
  if (!top) return false
  // Como pulsar Esc: el diálogo puede impedirlo (p. ej. «Ahora suena» cierra con su animación)
  const ev = new Event('cancel', { cancelable: true })
  if (top.dispatchEvent(ev)) top.close()
  return true
}

/** Instala el gestor del botón Atrás del sistema. Va dentro del router (en AppShell). */
export function useSystemBack(): void {
  const back = useBack()
  const backRef = useRef(back)
  backRef.current = back
  useEffect(() => {
    const w = window as unknown as { __ytmpBack?: () => boolean }
    w.__ytmpBack = () => {
      const overlay = overlayStack[overlayStack.length - 1]
      if (overlay) {
        overlay.close()
        return true
      }
      if (closeTopDialog()) return true
      if (!backRef.current.visible) return false
      backRef.current.goBack()
      return true
    }
    return () => { delete w.__ytmpBack }
  }, [])
}

// Posición del scroll de cada entrada del historial, para devolverla al volver atrás
const scrollByKey = new Map<string, number>()
let visibleKey = ''

/**
 * Al navegar hacia delante, arriba del todo; al volver (atrás/adelante), donde estaba.
 * Espera a que la vista cargue lo suficiente (hasta 4 s) antes de colocar el scroll.
 */
export function useScrollRestoration(): void {
  const location = useLocation()
  const navType = useNavigationType()

  useEffect(() => {
    let frame = 0
    // Se guarda con la clave de la pantalla visible en ese momento: al cambiar a una pantalla
    // más corta el navegador recorta el scroll, y eso no debe pisar la posición de la anterior
    const save = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => scrollByKey.set(visibleKey, window.scrollY))
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', save)
    }
  }, [])

  useLayoutEffect(() => {
    visibleKey = location.key
    const target = navType === 'POP' ? scrollByKey.get(location.key) : undefined
    if (!target) {
      window.scrollTo({ top: 0 })
      return
    }
    let cancelled = false
    const started = performance.now()
    const stop = () => { cancelled = true }
    // Si la persona toca o desplaza mientras tanto, no se le mueve la página
    window.addEventListener('wheel', stop, { passive: true, once: true })
    window.addEventListener('touchstart', stop, { passive: true, once: true })
    const tryRestore = () => {
      if (cancelled) return
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (max >= target || performance.now() - started > 4000) {
        window.scrollTo({ top: Math.min(target, Math.max(0, max)) })
        return
      }
      window.scrollTo({ top: max })
      requestAnimationFrame(tryRestore)
    }
    tryRestore()
    return () => {
      cancelled = true
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
    }
  }, [location.key]) // eslint-disable-line react-hooks/exhaustive-deps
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
