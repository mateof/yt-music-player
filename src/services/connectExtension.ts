/**
 * Puente con la extensión "YT Music Player Connect".
 * La extensión inyecta un content script que responde a postMessage en el mismo origen.
 * Las cookies nunca pasan por la página: la extensión las envía al servidor tras confirmación.
 */
import i18n from '../i18n'
import { getApiToken, getBackendUrl } from './api'

export const EXTENSION_RELEASES_URL = 'https://github.com/mateof/yt-music-player/releases/latest'

interface ExtensionMessage {
  source: 'ytmp-extension'
  type: 'ready' | 'connect-result' | 'connect-pending'
  requestId?: string
  ok?: boolean
  message?: string
  version?: string
}

function isExtensionMessage(event: MessageEvent): event is MessageEvent<ExtensionMessage> {
  return event.source === window && event.origin === location.origin && event.data?.source === 'ytmp-extension'
}

/** Resuelve con la versión de la extensión, o null si no responde en `timeoutMs`. */
export function detectExtension(timeoutMs = 800): Promise<string | null> {
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (isExtensionMessage(event) && event.data.type === 'ready') {
        cleanup()
        resolve(event.data.version ?? 'unknown')
      }
    }
    const timer = window.setTimeout(() => {
      cleanup()
      resolve(null)
    }, timeoutMs)
    const cleanup = () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
    window.addEventListener('message', onMessage)
    window.postMessage({ source: 'ytmp-app', type: 'ping' }, location.origin)
  })
}

/** Pide a la extensión que envíe la sesión de YouTube Music al servidor configurado. */
export function connectWithExtension(
  onPending?: () => void,
  timeoutMs = 120_000,
): Promise<{ ok: boolean; message: string }> {
  const requestId = crypto.randomUUID()
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (!isExtensionMessage(event) || event.data.requestId !== requestId) return
      if (event.data.type === 'connect-pending') {
        onPending?.()
        return
      }
      if (event.data.type === 'connect-result') {
        cleanup()
        resolve({ ok: !!event.data.ok, message: event.data.message ?? '' })
      }
    }
    const timer = window.setTimeout(() => {
      cleanup()
      resolve({ ok: false, message: i18n.t('dialogs:login.extTimeout') })
    }, timeoutMs)
    const cleanup = () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
    window.addEventListener('message', onMessage)
    window.postMessage(
      { source: 'ytmp-app', type: 'connect', requestId, backendUrl: getBackendUrl(), apiToken: getApiToken() },
      location.origin,
    )
  })
}
