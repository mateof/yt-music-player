import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LibraryBig, Plus } from 'lucide-react'
import { getErrorMessage, getPodcastSaved, setPodcastSaved } from '../../services/api'
import { toast } from '../../ui/toast'

/**
 * Añadir un podcast a la biblioteca de YouTube Music (aparece en «Mis podcasts»). Servidor 1.4.8.
 * Sin sesión de YouTube Music, o con un servidor antiguo, no se muestra.
 */
export function SavePodcastButton({ podcastId, name }: { podcastId: string; name: string }) {
  const { t } = useTranslation('podcasts')
  const [saved, setSaved] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setSaved(null)
    if (!podcastId.startsWith('MPSP')) return
    getPodcastSaved(podcastId).then((s) => { if (!cancelled) setSaved(s) }).catch(() => {})
    return () => { cancelled = true }
  }, [podcastId])

  if (saved === null) return null

  const change = async (on: boolean) => {
    setBusy(true)
    setSaved(on)
    try {
      await setPodcastSaved(podcastId, on)
      if (on) toast(t('savedTo', { name }), 'success')
      else toast(t('removedFrom', { name }), 'info', { action: { label: t('undo'), onClick: () => void change(true) } })
    } catch (e) {
      setSaved(!on)
      toast(getErrorMessage(e, t('saveError')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className={`btn h-12 ${saved ? 'btn-secondary' : 'btn-primary'}`}
      aria-pressed={saved}
      disabled={busy}
      onClick={() => void change(!saved)}
    >
      {saved ? <LibraryBig className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
      {saved ? t('saved') : t('save')}
    </button>
  )
}
