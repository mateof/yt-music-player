import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListMusic, Rss } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { getErrorMessage, triggerDownload } from '../../services/api'
import { findFeedUrl, m3uUrl } from '../../services/feeds'
import { Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { copyWithToast } from './FeedSettings'

/** Botones de una carpeta descargada: bajar la lista .m3u8 y copiar la URL del feed RSS (apps de podcasts). */
export function LocalFeedActions({ playlistName, folder, className = 'btn btn-secondary h-12' }: { playlistName: string; folder?: string | null; className?: string }) {
  const { t } = useTranslation('feeds')
  const app = useApp()
  const [busy, setBusy] = useState(false)
  if (!app.hasFeature('feeds')) return null

  const copyFeed = async () => {
    setBusy(true)
    try {
      const url = await findFeedUrl(playlistName, folder)
      if (!url) {
        toast(t('feedNotFound'), 'error')
        return
      }
      await copyWithToast(url, t('feedCopied'), t('copyFailed'))
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => triggerDownload(m3uUrl(playlistName), `${playlistName}.m3u8`)} title={t('m3uHint')}>
        <ListMusic className="size-4" aria-hidden /> {t('m3u')}
      </button>
      <button type="button" className={className} onClick={copyFeed} disabled={busy} title={t('rssHint')}>
        {busy ? <Spinner className="size-4" /> : <Rss className="size-4" aria-hidden />} {t('copyRss')}
      </button>
    </>
  )
}
