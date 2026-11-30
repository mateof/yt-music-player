import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellPlus, BellRing } from 'lucide-react'
import { ChannelSubscription, getChannelSubscription, getErrorMessage, setChannelSubscription } from '../../services/api'
import { formatNumber } from '../../i18n/format'
import { toast } from '../../ui/toast'

/**
 * Suscribirse a un canal de YouTube o a un artista desde la app (servidor 1.4.7).
 * Sin sesión de YouTube Music no se muestra el botón, solo los suscriptores.
 */
export function SubscribeButton({ channelId, name }: { channelId: string; name: string }) {
  const { t } = useTranslation('podcasts')
  const [state, setState] = useState<ChannelSubscription | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setState(null)
    if (!/^UC[\w-]{22}$/.test(channelId)) return
    getChannelSubscription(channelId).then((s) => { if (!cancelled) setState(s) }).catch(() => {})
    return () => { cancelled = true }
  }, [channelId])

  if (!state) return null
  const subscribers = state.subscribers ? t('subscribers', { value: formatNumber(state.subscribers, { notation: 'compact', maximumFractionDigits: 1 }) }) : null
  if (state.subscribed === null || !state.canSubscribe) {
    return subscribers ? <p className="basis-full text-sm text-muted">{subscribers}</p> : null
  }

  const change = async (on: boolean) => {
    setBusy(true)
    setState((s) => (s ? { ...s, subscribed: on, subscribers: s.subscribers ? s.subscribers + (on ? 1 : -1) : s.subscribers } : s))
    try {
      await setChannelSubscription(channelId, on)
      if (on) toast(t('subscribedTo', { name }), 'success')
      else toast(t('unsubscribedFrom', { name }), 'info', { action: { label: t('undo'), onClick: () => void change(true) } })
    } catch (e) {
      setState((s) => (s ? { ...s, subscribed: !on } : s))
      toast(getErrorMessage(e, t('subscribeError')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={`btn h-12 ${state.subscribed ? 'btn-secondary' : 'btn-primary'}`}
        aria-pressed={state.subscribed}
        disabled={busy}
        onClick={() => void change(!state.subscribed)}
      >
        {state.subscribed ? <BellRing className="size-4" aria-hidden /> : <BellPlus className="size-4" aria-hidden />}
        {state.subscribed ? t('subscribed') : t('subscribe')}
      </button>
      {subscribers && <p className="basis-full text-sm text-muted">{subscribers}</p>}
    </>
  )
}
