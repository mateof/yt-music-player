import { Capacitor } from '@capacitor/core'
import { installNativeMediaSession } from './mediaSession'

/** True dentro de la app Android (Capacitor); false en el navegador / PWA. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

/**
 * Arranque específico de la app nativa. Se llama antes de montar React (síncrono, para que el
 * reproductor ya vea la Media Session nativa en su primer render).
 * - Media Session nativa: notificación y pantalla de bloqueo con servicio en primer plano.
 * - Sin service worker: el build de Capacitor no lo genera; se eliminan registros previos.
 */
export function initNativeApp(): void {
  if (!isNativeApp()) return
  document.documentElement.dataset.native = Capacitor.getPlatform()
  installNativeMediaSession()
  navigator.serviceWorker
    ?.getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => {})
}
