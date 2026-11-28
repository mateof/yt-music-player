import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Eye, EyeOff, RefreshCw, Rss } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { getErrorMessage, getServerSettings, saveServerSettings } from '../../services/api'
import { FeedsInfo, getFeeds, regenerateFeedKey } from '../../services/feeds'
import { ConfirmDialog } from '../../components/dialogs/dialogs'
import { ErrorBox, SkeletonRows, Switch, copyText } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { SettingsCard } from '../SettingsCard'

export async function copyWithToast(text: string, okMessage: string, failMessage: string): Promise<void> {
  if (await copyText(text)) toast(okMessage, 'success')
  else toast(failMessage, 'error')
}

/** Ajustes → Feeds RSS y M3U: clave secreta de los feeds, URL por carpeta y escritura de .m3u8 (admin). */
export function FeedSettings() {
  const { t } = useTranslation('feeds')
  const app = useApp()
  const [info, setInfo] = useState<FeedsInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reveal, setReveal] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [writeM3u, setWriteM3u] = useState<boolean | null>(null)
  const enabled = app.hasFeature('feeds')

  const load = () => {
    setError(null)
    getFeeds(true).then(setInfo).catch((e) => setError(getErrorMessage(e)))
  }
  useEffect(() => {
    if (!enabled) return
    load()
    if (app.isAdmin) getServerSettings().then((s) => setWriteM3u(s.write_m3u ?? true)).catch(() => setWriteM3u(null))
  }, [enabled, app.isAdmin, app.backendUrl])

  if (!enabled) return null

  const regenerate = async () => {
    try {
      setInfo(await regenerateFeedKey())
      toast(t('regenerated'), 'success')
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    }
  }

  const toggleM3u = async (v: boolean) => {
    setWriteM3u(v)
    try {
      const s = await saveServerSettings({ write_m3u: v })
      setWriteM3u(s.write_m3u ?? v)
    } catch (e) {
      setWriteM3u(!v)
      toast(getErrorMessage(e), 'error')
    }
  }

  const masked = info ? `${info.feed_key.slice(0, 4)}${'•'.repeat(Math.max(4, info.feed_key.length - 4))}` : ''
  const copied = t('copied')
  const copyFailed = t('copyFailed')

  return (
    <SettingsCard id="feeds" title={t('title')} icon={Rss} description={t('description')}>
      {error ? <ErrorBox onRetry={load}>{error}</ErrorBox> : !info ? <SkeletonRows count={2} /> : (
        <>
          <p className="label" id="feed-key-label">{t('keyLabel')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-40 rounded-xl bg-surface2/70 px-3 py-2 font-mono text-sm break-all" aria-labelledby="feed-key-label">{reveal ? info.feed_key : masked}</code>
            <button type="button" className="icon-btn" onClick={() => setReveal(!reveal)} aria-pressed={reveal} aria-label={reveal ? t('hideKey') : t('showKey')} title={reveal ? t('hideKey') : t('showKey')}>
              {reveal ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirm(true)}><RefreshCw className="size-4" aria-hidden /> {t('regenerate')}</button>
          </div>
          <p className="hint">{t('keyHint')}</p>

          <h3 className="text-sm font-semibold mt-5 mb-2">{t('feedsTitle', { count: info.feeds.length })}</h3>
          {info.feeds.length === 0 ? <p className="text-sm text-muted">{t('noFeeds')}</p> : (
            <ul className="divide-y divide-line/50 rounded-2xl border border-line/60 max-h-72 overflow-y-auto">
              {info.feeds.map((f) => (
                <li key={f.name} className="flex items-center gap-3 p-2.5 pl-3">
                  <Rss className="size-4 text-muted shrink-0" aria-hidden />
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">{f.name}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyWithToast(f.url, copied, copyFailed)} aria-label={t('copyFeedOf', { name: f.name })}>
                    <Copy className="size-4" aria-hidden /> <span className="max-sm:sr-only">{t('copyUrl')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {app.isAdmin && writeM3u !== null && (
        <div className="mt-4 border-t border-line/50">
          <Switch checked={writeM3u} onChange={toggleM3u} label={t('writeM3u')} description={t('writeM3uHint')} />
        </div>
      )}

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={regenerate} title={t('regenerateTitle')} confirmLabel={t('regenerate')} danger>
        <p>{t('regenerateText')}</p>
      </ConfirmDialog>
    </SettingsCard>
  )
}
