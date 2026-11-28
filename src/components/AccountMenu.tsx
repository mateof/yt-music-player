import { useState } from 'react'
import { CircleUserRound, LogIn, Plug, RefreshCw, Settings, Unplug } from 'lucide-react'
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
  const app = useApp()
  const go = useTransitionNavigate()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const s = app.authStatus
  const status = s?.authenticated ? { label: 'Conectado', tone: 'text-success' } : s?.expired ? { label: 'Sesión caducada', tone: 'text-warning' } : { label: 'Sin conectar', tone: 'text-muted' }

  const disconnect = async () => {
    try {
      await app.logoutYt()
      toast('YouTube Music desconectado', 'info', {
        timeout: 10000,
        action: {
          label: 'Deshacer',
          onClick: () => {
            restoreAuth().then(() => app.refreshAuth()).then(() => toast('Sesión restaurada', 'success')).catch((e) => toast(getErrorMessage(e, 'No se pudo restaurar'), 'error'))
          },
        },
      })
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo cerrar la sesión'), 'error')
    }
  }

  return (
    <>
      <Menu
        label="Cuenta"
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
              <p className="text-sm font-semibold">{app.me?.name ?? 'Usuario'} {app.me?.is_admin && <span className="badge bg-accent/15 text-accent ml-1">Admin</span>}</p>
              <p className="text-xs text-muted mt-1">YouTube Music: <span className={`font-semibold ${status.tone}`}>{status.label}</span></p>
              {s?.last_check && <p className="text-[11px] text-subtle">Última comprobación {timeAgo(s.last_check)}</p>}
            </div>
            <MenuSeparator />
            <MenuItem icon={s?.authenticated ? <RefreshCw /> : <LogIn />} onClick={() => { close(); app.requestLogin() }}>{s?.authenticated ? 'Actualizar cookies' : 'Conectar YouTube Music'}</MenuItem>
            <MenuItem icon={<Plug />} onClick={async () => {
              close()
              const r = await app.checkCookies()
              toast(r?.authenticated ? 'Las cookies siguen siendo válidas' : r?.expired ? 'Las cookies han caducado' : 'Estado actualizado', r?.authenticated ? 'success' : 'info')
            }}>Comprobar ahora</MenuItem>
            {s?.authenticated && <MenuItem icon={<Unplug />} danger onClick={() => { close(); setConfirmOpen(true) }}>Desconectar YouTube Music</MenuItem>}
            <MenuSeparator />
            <MenuItem icon={<Settings />} onClick={() => { close(); go('/settings') }}>Ajustes</MenuItem>
          </div>
        )}
      </Menu>
      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={disconnect} title="¿Desconectar YouTube Music?" confirmLabel="Desconectar" danger>
        Se borrarán las credenciales guardadas en el servidor. Podrás deshacerlo justo después o volver a conectar más tarde.
      </ConfirmDialog>
    </>
  )
}
