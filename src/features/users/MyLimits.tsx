import { useTranslation } from 'react-i18next'
import { getMyLimits } from '../../services/api'
import { useAsync } from '../../ui/useAsync'
import { UsageLine } from './UsersAdmin'

/** Mis límites de descargas al servidor (si tengo; los administradores no). */
export function MyLimits() {
  const { t } = useTranslation('admin')
  const res = useAsync(getMyLimits, [])
  if (!res.data?.limits) return null
  return (
    <p className="text-xs text-muted mb-4" role="note">
      {t('limits.mine')} <UsageLine usage={res.data.usage} limits={res.data.limits} />
      {res.data.limits.active_jobs ? ` · ${t('limits.activeJobs', { count: res.data.limits.active_jobs })}` : ''}
    </p>
  )
}
