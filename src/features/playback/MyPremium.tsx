import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MyPremium, getErrorMessage, getMyPremium, setMyPremium } from '../../services/api'
import { Switch } from '../../ui/primitives'
import { toast } from '../../ui/toast'

/**
 * Premium propio (servidor 1.4.22): si el administrador lo permite, cada usuario puede pedir el audio
 * con su propia cuenta de YouTube Music Premium (~256 kbps). Si no, se usa el que comparta el admin.
 */
export function MyPremiumSettings() {
  const { t } = useTranslation('settings')
  const [state, setState] = useState<MyPremium | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getMyPremium().then(setState).catch(() => setState(null)) // servidor anterior: no se muestra
  }, [])

  if (!state || (!state.allowed && !state.shared)) return null
  const change = async (use: boolean) => {
    setBusy(true)
    try {
      setState(await setMyPremium(use))
    } catch (e) {
      toast(getErrorMessage(e, t('premium.failed')), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-4 pt-4 border-t border-line/50">
      <h3 className="font-semibold">{t('premium.title')}</h3>
      {state.allowed ? (
        <Switch
          checked={state.use}
          disabled={busy}
          onChange={change}
          label={t('premium.useMine')}
          description={state.use ? t('premium.usingMine') : state.shared ? t('premium.mineOrShared') : t('premium.mineHint')}
        />
      ) : (
        <p className="text-xs text-muted mt-1">{t('premium.sharedOnly')}</p>
      )}
    </div>
  )
}
