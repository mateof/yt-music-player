/**
 * Audio sin conexión en la app Android.
 *
 * En la web, el service worker responde las peticiones de /api/stream/… con lo guardado en la
 * caché `offline-audio` (con Range). La app Android no tiene service worker, así que el audio se
 * guarda en la misma caché (Cache Storage del WebView) y, al reproducir, se lee de ahí y se pasa
 * al <audio> como URL blob: funciona sin red y permite saltar (los blob admiten Range).
 */
import { OFFLINE_AUDIO_CACHE } from '../../services/api'

const MAX_URLS = 20
/** URL de red → URL blob (estable: la precarga y la carga deben coincidir). */
const blobUrls = new Map<string, string>()

function remember(key: string, blobUrl: string): string {
  blobUrls.set(key, blobUrl)
  // Los blob grandes viven en disco; se liberan los más antiguos sin tocar los recientes
  while (blobUrls.size > MAX_URLS) {
    const [oldKey, oldUrl] = blobUrls.entries().next().value as [string, string]
    blobUrls.delete(oldKey)
    URL.revokeObjectURL(oldUrl)
  }
  return blobUrl
}

function cacheKey(url: string): string {
  // El token (?api_key=…) puede cambiar; lo que identifica el audio es la ruta
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return url
  }
}

/** URL para reproducir `url`: la copia guardada si existe; si no, la de red. */
export async function playableUrl(url: string): Promise<string> {
  if (typeof caches === 'undefined') return url
  const key = cacheKey(url)
  const known = blobUrls.get(key)
  if (known) return known
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE)
    const hit = await cache.match(url, { ignoreVary: true }) ?? await cache.match(url, { ignoreSearch: true, ignoreVary: true })
    if (!hit) return url
    const blob = await hit.blob()
    return blobUrls.get(key) ?? remember(key, URL.createObjectURL(blob))
  } catch {
    return url
  }
}

/** Versión síncrona: la URL blob si ya se resolvió antes (precarga), si no la de red. */
export function knownPlayableUrl(url: string): string {
  return blobUrls.get(cacheKey(url)) ?? url
}
