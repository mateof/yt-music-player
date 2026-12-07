import { useEffect, useState } from 'react'

function topModal(): HTMLDialogElement | null {
  const open = Array.from(document.querySelectorAll('dialog')).filter((d) => d.matches(':modal'))
  return open[open.length - 1] ?? null
}

/**
 * El <dialog> modal abierto más reciente (o null), mientras `active`.
 * Con un diálogo modal abierto, todo lo de fuera queda inerte aunque un popover se pinte encima:
 * lo que deba poder pulsarse (avisos, barra de la muestra) se monta dentro con createPortal.
 */
export function useModalHost(active: boolean): HTMLDialogElement | null {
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
