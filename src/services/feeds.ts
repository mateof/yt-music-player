import { buildBackendUrl, getApi, getBackendUrl } from './api'

/** Exportar descargas: listas M3U y feeds RSS para apps de podcasts (contrato v1.3.0, §4). */

export interface FeedEntry {
  name: string
  url: string
}

export interface FeedsInfo {
  feed_key: string
  feeds: FeedEntry[]
}

/** Las URL de los feeds pueden venir relativas: resolverlas contra el servidor configurado. */
function absolutize(info: FeedsInfo): FeedsInfo {
  const base = `${getBackendUrl().replace(/\/+$/, '')}/`
  return {
    ...info,
    feeds: (info.feeds ?? []).map((f) => {
      try {
        return { ...f, url: new URL(f.url, base).href }
      } catch {
        return f
      }
    }),
  }
}

let cache: { at: number; data: FeedsInfo } | null = null

export async function getFeeds(force = false): Promise<FeedsInfo> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.data
  const data = absolutize((await getApi().get<FeedsInfo>('/api/feeds')).data)
  cache = { at: Date.now(), data }
  return data
}

export async function regenerateFeedKey(): Promise<FeedsInfo> {
  const res = (await getApi().post<Partial<FeedsInfo>>('/api/feeds/regenerate')).data
  cache = null
  // El servidor puede devolver solo la clave nueva: recargar la lista completa en ese caso
  if (res && Array.isArray(res.feeds) && res.feed_key) {
    const data = absolutize(res as FeedsInfo)
    cache = { at: Date.now(), data }
    return data
  }
  return getFeeds(true)
}

/** Feed RSS de una carpeta descargada (por nombre de playlist o de carpeta). */
export async function findFeedUrl(...names: Array<string | null | undefined>): Promise<string | null> {
  const info = await getFeeds()
  const wanted = names.filter(Boolean) as string[]
  const hit = info.feeds.find((f) => wanted.includes(f.name)) ?? info.feeds.find((f) => wanted.some((w) => w.toLowerCase() === f.name.toLowerCase()))
  return hit?.url ?? null
}

export function m3uUrl(playlistName: string): string {
  return buildBackendUrl(`/api/local/playlists/${encodeURIComponent(playlistName)}/m3u`)
}
