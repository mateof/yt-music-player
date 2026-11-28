import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, ExternalLink, ShieldCheck } from 'lucide-react'
import { Dialog, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { formatBytes } from '../../i18n/format'
import { isNativeApp } from '../../native/platform'
import { AppUpdater, findUpdate, RELEASES_PAGE } from '../../native/updater'
import type { AppUpdate as Update, DownloadProgress, UpdaterErrorCode } from '../../native/updater'

const CHECK_EVERY = 6 * 60 * 60 * 1000
const FIRST_CHECK_DELAY = 4000
const DISMISSED_KEY = 'yt-music-update-dismissed'
export const CHECK_EVENT = 'app-update:check'

/** Pide comprobar actualizaciones ahora (botón de Ajustes); avisa también si ya está al día. */
export function requestUpdateCheck(): void {
  window.dispatchEvent(new Event(CHECK_EVENT))
}

type Phase = 'available' | 'downloading' | 'permission' | 'installing' | 'error'

/**
 * App Android: busca nuevas versiones en GitHub Releases al arrancar, al volver a la app y cada
 * 6 h. Si hay una, muestra un aviso; al aceptar descarga el APK y abre el instalador.
 */
export function AppUpdatePrompt() {
  const { t } = useTranslation('update')
  const [update, setUpdate] = useState<Update | null>(null)
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('available')
  const [progress, setProgress] = useState<DownloadProgress | null>(null)
  const [error, setError] = useState<{ code: UpdaterErrorCode | 'UNKNOWN'; message: string } | null>(null)
  const lastCheck = useRef(0)
  const busy = useRef(false)

  const check = useCallback(async (manual: boolean) => {
    if (busy.current) return
    busy.current = true
    lastCheck.current = Date.now()
    try {
      const found = await findUpdate()
      if (!found) {
        if (manual) toast(t('upToDate', { version: __APP_VERSION__ }), 'success')
        return
      }
      setUpdate(found)
      if (manual || localStorage.getItem(DISMISSED_KEY) !== found.version) {
        setPhase('available')
        setError(null)
        setOpen(true)
      }
    } catch {
      if (manual) toast(t('checkFailed'), 'error')
    } finally {
      busy.current = false
    }
  }, [t])

  useEffect(() => {
    if (!isNativeApp()) return
    const first = window.setTimeout(() => check(false), FIRST_CHECK_DELAY)
    const timer = window.setInterval(() => check(false), CHECK_EVERY)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck.current > CHECK_EVERY) check(false)
    }
    const onManual = () => check(true)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(CHECK_EVENT, onManual)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(CHECK_EVENT, onManual)
    }
  }, [check])

  const fail = (e: unknown) => {
    const code = ((e as { code?: string })?.code ?? 'UNKNOWN') as UpdaterErrorCode | 'UNKNOWN'
    setError({ code, message: (e as Error)?.message ?? '' })
    setPhase('error')
  }

  const install = async () => {
    try {
      const { allowed } = await AppUpdater.canInstall()
      if (!allowed) { setPhase('permission'); return }
      await AppUpdater.install()
      setPhase('installing')
    } catch (e) {
      fail(e)
    }
  }

  const download = async () => {
    if (!update) return
    setPhase('downloading')
    setProgress({ downloaded: 0, total: update.size || -1 })
    const handle = await AppUpdater.addListener('downloadProgress', (p) => setProgress(p))
    try {
      await AppUpdater.download({ url: update.apkUrl })
      await install()
    } catch (e) {
      fail(e)
    } finally {
      handle.remove()
    }
  }

  const allowInstalls = async () => {
    try {
      const { allowed } = await AppUpdater.openInstallSettings()
      if (allowed) await install()
    } catch (e) {
      fail(e)
    }
  }

  const later = () => {
    if (update) localStorage.setItem(DISMISSED_KEY, update.version)
    setOpen(false)
  }

  if (!update) return null
  const total = progress && progress.total > 0 ? progress.total : update.size
  const pct = progress && total > 0 ? Math.min(100, (progress.downloaded / total) * 100) : 0

  const footer = phase === 'available' ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={later}>{t('later')}</button>
      <button type="button" className="btn btn-primary" onClick={download}><Download className="size-4" aria-hidden /> {t('update')}</button>
    </>
  ) : phase === 'permission' ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{t('later')}</button>
      <button type="button" className="btn btn-primary" onClick={allowInstalls}><ShieldCheck className="size-4" aria-hidden /> {t('allow')}</button>
    </>
  ) : phase === 'installing' ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{t('close')}</button>
      <button type="button" className="btn btn-primary" onClick={install}>{t('installAgain')}</button>
    </>
  ) : phase === 'error' ? (
    <>
      <a className="btn btn-ghost" href={update.pageUrl || RELEASES_PAGE} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden /> {t('openReleases')}</a>
      {error?.code !== 'SIGNATURE_MISMATCH' && <button type="button" className="btn btn-primary" onClick={download}>{t('retry')}</button>}
    </>
  ) : null

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title={t('title', { version: update.version })}
      description={t('current', { version: __APP_VERSION__ })}
      dismissible={phase !== 'downloading'}
      footer={footer}
    >
      {phase === 'available' && (
        <div className="space-y-3 text-sm">
          <p>{t('available', { size: formatBytes(update.size) })}</p>
          {update.notes && (
            <div className="max-h-48 overflow-y-auto rounded-xl bg-surface2/70 p-3">
              <p className="text-xs font-semibold text-muted mb-1">{t('notes')}</p>
              <p className="whitespace-pre-wrap text-muted">{update.notes.replace(/^#+\s*/gm, '').replace(/[*`>_]/g, '').slice(0, 1500)}</p>
            </div>
          )}
          <p className="text-xs text-muted">{t('confirmHint')}</p>
        </div>
      )}
      {phase === 'downloading' && (
        <div className="space-y-2" role="status">
          <p className="text-sm inline-flex items-center gap-2"><Spinner className="size-4" /> {t('downloading')}</p>
          <div className="h-2 rounded-full bg-fg/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t('downloading')}>
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-muted tabular-nums">{formatBytes(progress?.downloaded ?? 0)}{total > 0 ? ` / ${formatBytes(total)}` : ''}</p>
        </div>
      )}
      {phase === 'permission' && <p className="text-sm">{t('permission')}</p>}
      {phase === 'installing' && <p className="text-sm">{t('installing')}</p>}
      {phase === 'error' && (
        <p className="text-sm text-danger" role="alert">
          {error?.code === 'SIGNATURE_MISMATCH' ? t('signatureMismatch') : error?.code === 'NOT_NEWER' ? t('notNewer') : t('failed', { message: error?.message || '' })}
        </p>
      )}
    </Dialog>
  )
}
