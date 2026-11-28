import { useEffect, useState } from 'react'

/**
 * Instalación como app.
 * Preferimos navigator.install() (Web Install API) si existe; si no, el evento
 * beforeinstallprompt (Chrome/Edge). Solo mostramos el botón cuando hay un mecanismo
 * funcional: en Safari/Firefox el navegador ofrece su propia opción (ver ayuda en Ajustes).
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const supportsWebInstall = typeof (Navigator.prototype as unknown as { install?: unknown }).install === 'function'

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: window-controls-overlay)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true
}

/** Registrar lo antes posible (antes de montar React) para no perder el evento. */
export function initInstallCapture(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    notify()
  })
  window.matchMedia('(display-mode: standalone)').addEventListener('change', notify)
}

export type InstallPlatform = 'prompt' | 'ios' | 'safari-mac' | 'firefox-desktop' | 'other'

export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent
  if (supportsWebInstall || deferred) return 'prompt'
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return 'safari-mac'
  if (/Firefox\//.test(ua) && !/Android/.test(ua)) return 'firefox-desktop'
  return 'other'
}

export function usePwaInstall() {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])

  const standalone = isStandalone()
  const canInstall = !standalone && !installed && (supportsWebInstall || deferred !== null)

  /** Llamar directamente desde el manejador del clic (requiere activación del usuario). */
  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    try {
      if (supportsWebInstall) {
        await (navigator as unknown as { install: () => Promise<void> }).install()
        installed = true
        notify()
        return 'accepted'
      }
      if (deferred) {
        // El evento es de un solo uso: descartarlo antes de esperar la respuesta
        const ev = deferred
        deferred = null
        notify()
        await ev.prompt()
        const { outcome } = await ev.userChoice
        return outcome
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'dismissed'
      console.error(e)
    }
    return 'unavailable'
  }

  return { canInstall, standalone, install, platform: installPlatform() }
}
