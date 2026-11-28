import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { TLink } from '../../ui/navigation'

const CACHE_KEY = 'yt-music-ytdlp-latest'
const CACHE_MS = 6 * 60 * 60 * 1000

/** Compara versiones de yt-dlp ("2026.11.23", "2026.11.23.1"); >0 si a es más nueva. */
export function compareYtdlp(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/** Última versión publicada en PyPI (admite CORS); se recuerda 6 h. */
async function latestYtdlp(): Promise<string | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as { at: number; version: string } | null
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.version
  } catch {
    // ignorar
  }
  try {
    const res = await fetch('https://pypi.org/pypi/yt-dlp/json', { cache: 'no-store' })
    if (!res.ok) return null
    const version = ((await res.json()) as { info?: { version?: string } }).info?.version ?? null
    if (version) localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), version }))
    return version
  } catch {
    return null
  }
}

/**
 * Versión de yt-dlp del servidor con aviso si hay una nueva. Los administradores van al panel
 * de «Estado del servidor», que la actualiza (y ofrece reiniciar) sin tocar el contenedor.
 */
export function YtdlpVersion() {
  const { t } = useTranslation('settings')
  const app = useApp()
  const current = app.health?.ytdlp_version ?? null
  const [latest, setLatest] = useState<string | null>(null)

  useEffect(() => {
    if (current) latestYtdlp().then(setLatest)
  }, [current])

  const outdated = !!(current && latest && compareYtdlp(latest, current) > 0)
  const canUpdate = app.isAdmin && app.hasFeature('status')
  return (
    <>
      <dd className="font-semibold truncate">{current ?? '—'}</dd>
      {current && latest && (
        outdated ? (
          <dd className="mt-1 text-xs text-warning">
            {t('connection.ytdlpNew', { version: latest })}
            {canUpdate && (
              <TLink to="/status?section=ytdlp" className="btn btn-primary btn-sm mt-1.5 w-full justify-center">
                <RefreshCw className="size-3.5" aria-hidden /> {t('connection.ytdlpUpdate')}
              </TLink>
            )}
          </dd>
        ) : (
          <dd className="mt-1 text-xs text-success">{t('connection.ytdlpUpToDate')}</dd>
        )
      )}
      {current && !outdated && canUpdate && (
        <dd><TLink to="/status?section=ytdlp" className="text-xs text-accent underline underline-offset-2">{t('connection.ytdlpManage')}</TLink></dd>
      )}
    </>
  )
}
