/**
 * Actualizaciones de la app Android desde GitHub Releases.
 *
 * La app no está en Google Play: cada versión publica el APK firmado en la Release de GitHub
 * (ver deploy.yml). Aquí se consulta la última Release, y el plugin nativo AppUpdater
 * (android/.../updater) descarga el APK, comprueba que se puede instalar encima y abre el
 * instalador del sistema.
 */
import { registerPlugin } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'

export const RELEASES_REPO = 'mateof/yt-music-player'
export const RELEASES_PAGE = `https://github.com/${RELEASES_REPO}/releases/latest`

export interface AppUpdate {
  version: string
  apkUrl: string
  apkName: string
  size: number
  notes: string
  pageUrl: string
}

export interface DownloadProgress {
  downloaded: number
  /** -1 si el servidor no envía el tamaño */
  total: number
}

export type UpdaterErrorCode = 'NEEDS_PERMISSION' | 'SIGNATURE_MISMATCH' | 'NOT_NEWER' | 'INVALID_APK' | 'DOWNLOAD_FAILED' | 'NOT_DOWNLOADED' | 'INVALID_URL'

interface AppUpdaterPlugin {
  canInstall(): Promise<{ allowed: boolean }>
  openInstallSettings(): Promise<{ allowed: boolean }>
  download(options: { url: string }): Promise<{ path: string }>
  install(): Promise<void>
  addListener(event: 'downloadProgress', fn: (p: DownloadProgress) => void): Promise<PluginListenerHandle>
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater')

/** Compara versiones "X.Y.Z" (con o sin "v"); >0 si a es más nueva. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => v.replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

interface GhAsset { name: string; browser_download_url: string; size: number }
interface GhRelease { tag_name: string; body?: string; html_url: string; draft?: boolean; prerelease?: boolean; assets: GhAsset[] }

/** Última versión publicada si es más nueva que la instalada; null si ya está al día. */
export async function findUpdate(current = __APP_VERSION__, signal?: AbortSignal): Promise<AppUpdate | null> {
  const res = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
    signal,
  })
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const rel = (await res.json()) as GhRelease
  if (rel.draft || rel.prerelease || compareVersions(rel.tag_name, current) <= 0) return null
  // El APK firmado (yt-music-player-X.Y.Z.apk); el "-debug" solo si no hay otro
  const apks = rel.assets.filter((a) => a.name.endsWith('.apk'))
  const apk = apks.find((a) => !a.name.includes('debug')) ?? apks[0]
  if (!apk) return null
  return {
    version: rel.tag_name.replace(/^v/i, ''),
    apkUrl: apk.browser_download_url,
    apkName: apk.name,
    size: apk.size,
    notes: (rel.body ?? '').trim(),
    pageUrl: rel.html_url,
  }
}
