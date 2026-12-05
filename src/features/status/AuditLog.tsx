import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollText } from 'lucide-react'
import { getAuditLog } from '../../services/admin'
import { Dialog, ErrorBox, SkeletonRows, Switch } from '../../ui/primitives'
import { useAsync } from '../../ui/useAsync'
import { formatDateTime } from '../../i18n/format'

/** Botón y diálogo con el registro de seguridad del servidor (solo admins). */
export function AuditLogButton() {
  const { t } = useTranslation('status')
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        <ScrollText className="size-4" aria-hidden /> {t('audit.open')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('audit.title')} description={t('audit.subtitle')} wide>
        {open && <AuditList />}
      </Dialog>
    </>
  )
}

function AuditList() {
  const { t } = useTranslation('status')
  const [failures, setFailures] = useState(false)
  const res = useAsync(() => getAuditLog(failures), [failures])
  return (
    <div className="space-y-3">
      <Switch checked={failures} onChange={setFailures} label={t('audit.failuresOnly')} />
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={6} /> : (res.data?.length ?? 0) === 0 ? (
        <p className="text-sm text-muted">{t('audit.empty')}</p>
      ) : (
        <ul className="divide-y divide-line/50 text-sm">
          {res.data!.map((e) => (
            <li key={e.id} className="py-2">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={`font-medium ${e.ok ? '' : 'text-danger'}`}>{t(`audit.actions.${e.action}`, { defaultValue: e.action })}</span>
                <span className="text-xs text-muted">{formatDateTime(e.at)}</span>
              </p>
              <p className="text-xs text-muted break-words">
                {[e.user && t('audit.by', { user: e.user }), e.ip && t('audit.from', { ip: e.ip }),
                  e.detail && Object.entries(e.detail).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')]
                  .filter(Boolean).join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
