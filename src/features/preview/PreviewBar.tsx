import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AudioLines, X } from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { Spinner } from '../../ui/primitives'
import { failedStatus, stopPreview, usePreview } from './preview'

/**
 * Barra flotante mientras suena una muestra (en la app, no en la pantalla de invitado).
 * Pausa el reproductor durante la muestra y lo reanuda al acabar; si el usuario vuelve a darle al
 * play del reproductor, la muestra se para.
 */
export function PreviewBar() {
  const { t } = useTranslation('common')
  const preview = usePreview()
  const player = usePlayer()
  const isPlaying = player.playback.isPlaying
  const pausedByUs = useRef(false)
  const active = !!preview && !failedStatus(preview)

  useEffect(() => {
    if (active && isPlaying) {
      if (!pausedByUs.current) {
        pausedByUs.current = true
        player.togglePlay()
      } else {
        // Ya lo habíamos pausado y vuelve a sonar: el usuario quiere el reproductor
        pausedByUs.current = false
        stopPreview()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isPlaying])

  useEffect(() => {
    if (!active && pausedByUs.current) {
      pausedByUs.current = false
      if (!player.playback.isPlaying) player.togglePlay()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  useEffect(() => () => stopPreview(), [])

  // En la capa superior (popover), para verse también sobre el reproductor a pantalla completa.
  // Con un <dialog> modal abierto, todo lo de fuera queda inerte aunque se pinte encima: la barra
  // se monta dentro del diálogo para que se pueda pulsar.
  const ref = useRef<HTMLDivElement>(null)
  const shown = !!preview
  const host = useModalHost(shown)
  useEffect(() => {
    const el = ref.current
    if (!el?.showPopover) return
    try { el.showPopover() } catch { /* ya abierto */ }
  }, [shown, host])

  if (!preview) return null
  return createPortal(
    <div ref={ref} popover="manual" role="status" className="preview-bar">
      {preview.status === 'loading' ? <Spinner className="size-4 shrink-0" /> : <AudioLines className="size-4 shrink-0 text-accent" aria-hidden />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-muted">
          {preview.status === 'notfound' ? t('preview.notFound') : preview.status === 'error' ? t('preview.error') : preview.status === 'loading' ? t('preview.loading') : t('preview.label')}
        </p>
        <p className="truncate text-sm font-semibold">{preview.title}<span className="font-normal text-muted"> · {preview.artist}</span></p>
        <div className="mt-1 h-1 rounded-full bg-fg/10 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${Math.round(preview.progress * 100)}%` }} /></div>
      </div>
      <button type="button" className="icon-btn icon-btn-sm shrink-0" onClick={stopPreview} aria-label={t('preview.close')} title={t('preview.close')}>
        <X className="size-4" aria-hidden />
      </button>
    </div>,
    host ?? document.body,
  )
}

function topModal(): HTMLDialogElement | null {
  const open = Array.from(document.querySelectorAll('dialog')).filter((d) => d.matches(':modal'))
  return open[open.length - 1] ?? null
}

/** El <dialog> modal abierto más reciente (o null), mientras `active`. */
function useModalHost(active: boolean): HTMLDialogElement | null {
  const [host, setHost] = useState<HTMLDialogElement | null>(null)
  useEffect(() => {
    if (!active) return
    const update = () => setHost(topModal())
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
    return () => observer.disconnect()
  }, [active])
  return host
}
