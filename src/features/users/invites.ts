import { isNativeApp } from '../../native/platform'
import { normalizeBackendUrl } from '../../services/api'
import { PUBLIC_WEB_URL, isPrivateHost } from '../../services/party'

/**
 * Enlace de invitación para crear cuenta: `<frontend>/#/join?server=<url-backend>&invite=CODE`.
 * Igual que el de las fiestas: desde la app Android o un frontend local se usa la web pública.
 */
export function inviteUrl(server: string, code?: string | null): string {
  const local = isNativeApp() || isPrivateHost(window.location.hostname)
  const base = local ? PUBLIC_WEB_URL : `${window.location.origin}${window.location.pathname}`
  const p = new URLSearchParams({ server: normalizeBackendUrl(server) })
  if (code) p.set('invite', code)
  return `${base}#/join?${p}`
}
