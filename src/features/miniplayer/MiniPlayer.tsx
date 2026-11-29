import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Pause, PictureInPicture2, Play, SkipBack, SkipForward } from 'lucide-react'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import * as Q from '../../player/queue'
import { formatTime, hiResThumb } from '../../services/api'
import { Cover, Slider } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { currentCover } from '../../components/player/PlayerBar'
import i18n from '../../i18n'

/**
 * Mini reproductor flotante con Document Picture-in-Picture (Chrome/Edge 116+).
 * La ventana PiP es otro documento: copiamos las hojas de estilo y los atributos de <html>
 * (tema, esquema de color, idioma, color dinámico) y renderizamos con un portal de React,
 * así comparte el estado del reproductor con la app sin duplicar el audio.
 */

interface DocumentPiP {
  requestWindow: (opts?: { width?: number; height?: number; disallowReturnToOpener?: boolean; preferInitialWindowPlacement?: boolean }) => Promise<Window>
  window: Window | null
}

function getPiP(): DocumentPiP | null {
  return (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture ?? null
}

export const isMiniPlayerSupported = (): boolean => typeof window !== 'undefined' && 'documentPictureInPicture' in window

// ---------- Almacén mínimo con la ventana abierta ----------
let pipWindow: Window | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

function copyDocumentState(target: Document): () => void {
  const src = document.documentElement
  const dst = target.documentElement
  const sync = () => {
    for (const attr of Array.from(dst.attributes)) if (!src.hasAttribute(attr.name)) dst.removeAttribute(attr.name)
    for (const attr of Array.from(src.attributes)) dst.setAttribute(attr.name, attr.value)
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
    let m = target.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
    if (meta) {
      if (!m) {
        m = target.createElement('meta')
        m.name = 'color-scheme'
        target.head.appendChild(m)
      }
      m.content = meta.content
    }
    target.body.className = document.body.className
  }
  sync()
  // Tema, color dinámico (variables en style) e idioma cambian en caliente
  const mo = new MutationObserver(sync)
  mo.observe(src, { attributes: true })
  const metaEl = document.querySelector('meta[name="color-scheme"]')
  if (metaEl) mo.observe(metaEl, { attributes: true })
  return () => mo.disconnect()
}

function copyStyles(target: Document): void {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules).map((r) => r.cssText).join('\n')
      const style = target.createElement('style')
      style.textContent = css
      target.head.appendChild(style)
    } catch {
      // Hoja de otro origen sin CORS: enlazarla
      if (sheet.href) {
        const link = target.createElement('link')
        link.rel = 'stylesheet'
        link.href = sheet.href
        target.head.appendChild(link)
      }
    }
  }
}

export async function openMiniPlayer(): Promise<void> {
  const pip = getPiP()
  if (!pip) return
  if (pipWindow) {
    pipWindow.focus()
    return
  }
  try {
    const win = await pip.requestWindow({ width: 320, height: 380 })
    copyStyles(win.document)
    const stopSync = copyDocumentState(win.document)
    win.document.body.style.margin = '0'
    win.addEventListener('pagehide', () => {
      stopSync()
      pipWindow = null
      emit()
    }, { once: true })
    pipWindow = win
    emit()
  } catch {
    toast(i18n.t('miniplayer:failed'), 'error')
  }
}

export function closeMiniPlayer(): void {
  pipWindow?.close()
}

function useMiniPlayerWindow(): Window | null {
  return useSyncExternalStore(subscribe, () => pipWindow, () => null)
}

/** Botón para la barra del reproductor (oculto si el navegador no admite Document PiP). */
export function MiniPlayerButton({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const { t } = useTranslation('miniplayer')
  const win = useMiniPlayerWindow()
  if (!isMiniPlayerSupported()) return null
  const open = !!win
  const label = open ? t('close') : t('open')
  return (
    <button type="button" className={className} onClick={() => (open ? closeMiniPlayer() : openMiniPlayer())} aria-pressed={open} aria-label={label} title={label}>
      <PictureInPicture2 className={`size-5 ${open ? 'text-accent' : ''}`} aria-hidden />
    </button>
  )
}

function MiniPlayerUI({ win }: { win: Window }) {
  const { t } = useTranslation('miniplayer')
  const p = usePlayer()
  const cur = p.current
  const [drag, setDrag] = useState<number | null>(null)
  const title = cur ? Q.itemTitle(cur) : t('nothing')

  useEffect(() => {
    win.document.title = cur ? t('windowTitle', { title }) : t('title')
  }, [win, cur, title, t])

  // Atajos de teclado dentro de la ventana flotante
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement | null
      if (tgt && (tgt.tagName === 'BUTTON' || tgt.tagName === 'INPUT') && e.key === ' ') return
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault()
        p.togglePlay()
      } else if (e.key === 'ArrowRight' && e.shiftKey) p.next()
      else if (e.key === 'ArrowLeft' && e.shiftKey) p.previous()
    }
    win.addEventListener('keydown', onKey)
    return () => win.removeEventListener('keydown', onKey)
  }, [win, p])

  const { duration, isPlaying } = p.playback
  const { currentTime } = usePlayerTime()
  const max = isFinite(duration) && duration > 0 ? duration : 0
  const value = drag ?? Math.min(currentTime, max || currentTime)
  const commit = () => {
    if (drag !== null) p.seek(drag)
    setDrag(null)
  }
  const cover = hiResThumb(currentCover(p), 320)

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-bg text-fg font-sans select-none" aria-label={t('title')}>
      <div className="absolute inset-0" aria-hidden>
        {cover && <img src={cover} alt="" className="absolute inset-[-20%] w-[140%] h-[140%] object-cover blur-[40px] saturate-150 opacity-60" referrerPolicy="no-referrer" />}
        <div className="absolute inset-0 bg-gradient-to-b from-bg/20 via-bg/60 to-bg" />
      </div>
      <div className="relative flex h-full flex-col items-center justify-end gap-3 p-4">
        <Cover src={cover} size={320} rounded="rounded-2xl" priority className="w-full max-w-[min(14rem,52dvh)] shadow-lift" />
        <div className="w-full min-w-0 text-center">
          <p className="truncate font-display text-base font-bold" aria-live="polite">{title}</p>
          {cur && <p className="truncate text-xs text-muted">{Q.itemSubtitle(cur)}</p>}
        </div>
        <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-muted">
          <span className="w-9 text-right">{formatTime(value)}</span>
          <Slider
            min={0}
            max={max || 1}
            step={0.1}
            value={value}
            onChange={setDrag}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
            label={t('position')}
            valueText={t('positionValue', { current: formatTime(value), total: formatTime(max) })}
            disabled={!cur || !max}
            className="flex-1"
          />
          <span className="w-9">{formatTime(max)}</span>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button type="button" className="icon-btn [&_svg]:size-5" onClick={p.previous} disabled={!p.hasPrevious} aria-label={t('previous')} title={t('previous')}>
            <SkipBack className="fill-current" aria-hidden />
          </button>
          <button
            type="button"
            onClick={p.togglePlay}
            disabled={!cur}
            className="grid size-12 place-items-center rounded-full bg-fg text-bg shadow-soft disabled:opacity-40 [&_svg]:size-5"
            aria-label={isPlaying ? t('pause') : t('play')}
            autoFocus
          >
            {isPlaying ? <Pause className="fill-current" aria-hidden /> : <Play className="ml-0.5 fill-current" aria-hidden />}
          </button>
          <button type="button" className="icon-btn [&_svg]:size-5" onClick={p.next} disabled={!p.hasNext} aria-label={t('next')} title={t('next')}>
            <SkipForward className="fill-current" aria-hidden />
          </button>
        </div>
      </div>
    </main>
  )
}

/** Montado una vez en la app: renderiza el contenido en la ventana PiP mientras esté abierta. */
export function MiniPlayerHost() {
  const win = useMiniPlayerWindow()
  if (!win) return null
  return createPortal(<MiniPlayerUI win={win} />, win.document.body)
}
