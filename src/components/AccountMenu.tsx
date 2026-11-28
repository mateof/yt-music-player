import { useState } from 'react'
import { CircleUserRound, LogIn, Plug, RefreshCw, Settings, Unplug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../context/AppContext'
import { getErrorMessage, restoreAuth, timeAgo } from '../services/api'
import { useTransitionNavigate } from '../ui/navigation'
import { Menu, MenuItem, MenuSeparator } from '../ui/primitives'
import { toast } from '../ui/toast'
import { ConfirmDialog } from './dialogs/dialogs'

/**
 * Menú de cuenta (icono de persona): usuario de la app, estado de YouTube Music y acciones.
 * Desconectar pide confirmación en un <dialog> y ofrece "Deshacer" (POST /api/auth/restore).
 */
export function AccountMenu() {
  const { t } = useTranslation('shell')
  const app = useApp()
  const go = useTransitionNavigate()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const s = app.authStatus
  const status = s?.authenticated ? { label: t('account.connected'), tone: 'text-success' } : s?.expired ? { label: t('account.expired'), tone: 'text-warning' } : { label: t('account.disconnected'), tone: 'text-muted' }

  const disconnect = async () => {
    try {
      await app.logoutYt()
      toast(t('account.toastDisconnected'), 'info', {
        timeout: 10000,
        action: {
          label: t('account.undo'),
          onClick: () => {
            restoreAuth().then(() => app.refreshAuth()).then(() => toast(t('account.restored'), 'success')).catch((e) => toast(getErrorMessage(e, t('account.restoreFailed')), 'error'))
          },
        },
      })
    } catch (e) {
      toast(getErrorMessage(e, t('account.logoutFailed')), 'error')
    }
  }

  return (
    <>
      <Menu
        label={t('account.label')}
        triggerClassName="icon-btn relative"
        trigger={
          <>
            <CircleUserRound className="size-6" aria-hidden />
            <span className={`absolute bottom-1.5 right-1.5 size-2.5 rounded-full ring-2 ring-bg ${s?.authenticated ? 'bg-success' : s?.expired ? 'bg-warning' : 'bg-subtle'}`} aria-hidden />
          </>
        }
      >
        {(close) => (
          <div className="w-72">
            <div className="px-3 py-2">
              <p className="text-sm font-semibold">{app.me?.name ?? t('account.user')} {app.me?.is_admin && <span className="badge bg-accent/15 text-accent ml-1">{t('account.admin')}</span>}</p>
              <p className="text-xs text-muted mt-1">{t('account.ytMusic')} <span className={`font-semibold ${status.tone}`}>{status.label}</span></p>
              {s?.last_check && <p className="text-[11px] text-subtle">{t('account.lastCheck', { when: timeAgo(s.last_check) })}</p>}
            </div>
            <MenuSeparator />
            <MenuItem icon={s?.authenticated ? <RefreshCw /> : <LogIn />} onClick={() => { close(); app.requestLogin() }}>{s?.authenticated ? t('account.updateCookies') : t('account.connect')}</MenuItem>
            <MenuItem icon={<Plug />} onClick={async () => {
              close()
              const r = await app.checkCookies()
              toast(r?.authenticated ? t('account.cookiesValid') : r?.expired ? t('account.cookiesExpired') : t('account.statusUpdated'), r?.authenticated ? 'success' : 'info')
            }}>{t('account.checkNow')}</MenuItem>
            {s?.authenticated && <MenuItem icon={<Unplug />} danger onClick={() => { close(); setConfirmOpen(true) }}>{t('account.disconnect')}</MenuItem>}
            <MenuSeparator />
            <MenuItem icon={<Settings />} onClick={() => { close(); go('/settings') }}>{t('nav.settings')}</MenuItem>
          </div>
        )}
      </Menu>
      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={disconnect} title={t('account.confirmTitle')} confirmLabel={t('account.confirmLabel')} danger>
        {t('account.confirmBody')}
      </ConfirmDialog>
    </>
  )
}
