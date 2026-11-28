import { useEffect, useRef, useState } from 'react'
import { AuthStatus, getAuthStatus, logout, restoreAuth } from '../services/api'

interface AccountMenuProps {
  isAuthenticated: boolean
  onLogin: () => void
  onLoggedOut: () => void
  onRestored: () => void
  notify: (message: string, kind?: 'info' | 'success' | 'error') => void
}

/**
 * Menú de cuenta: el icono de la persona ya no desconecta directamente.
 * Desconectar pide confirmación y, si el servidor lo permite, se puede deshacer.
 */
export function AccountMenu({ isAuthenticated, onLogin, onLoggedOut, onRestored, notify }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!open) return
    getAuthStatus().then(setStatus).catch(() => setStatus(null))
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleRestore = async () => {
    setBusy(true)
    try {
      await restoreAuth()
      notify('Sesión de YouTube Music restaurada', 'success')
      onRestored()
    } catch {
      notify('No se pudo restaurar la sesión anterior', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmLogout = async () => {
    dialogRef.current?.close()
    setBusy(true)
    try {
      await logout()
      setOpen(false)
      onLoggedOut()
      const after = await getAuthStatus().catch(() => null)
      if (after?.can_restore) {
        notify('YouTube Music desconectado. Puedes restaurarlo desde el menú de cuenta.', 'info')
      } else {
        notify('YouTube Music desconectado', 'info')
      }
    } catch {
      notify('No se pudo cerrar la sesión', 'error')
    } finally {
      setBusy(false)
    }
  }

  const label = isAuthenticated ? 'Cuenta de YouTube Music: conectada' : 'Cuenta de YouTube Music'

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`p-2 transition-colors ${isAuthenticated ? 'text-green-400 hover:text-green-300' : 'text-gray-400 hover:text-white'}`}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-72 rounded-lg border border-gray-700 bg-gray-800 p-3 shadow-xl z-50 text-sm"
        >
          <p className="text-gray-400 mb-1">YouTube Music</p>
          <p className={`font-medium mb-3 ${isAuthenticated ? 'text-green-400' : 'text-gray-300'}`}>
            {isAuthenticated ? (status?.message ?? 'Conectado') : 'Sin conectar'}
          </p>

          <div className="flex flex-col gap-1">
            <button
              role="menuitem"
              onClick={() => { setOpen(false); onLogin() }}
              className="text-left px-3 py-2 rounded hover:bg-gray-700 text-white"
            >
              {isAuthenticated ? 'Actualizar cookies' : 'Conectar YouTube Music'}
            </button>
            {!isAuthenticated && status?.can_restore && (
              <button
                role="menuitem"
                disabled={busy}
                onClick={handleRestore}
                className="text-left px-3 py-2 rounded hover:bg-gray-700 text-white disabled:opacity-50"
              >
                Restaurar sesión anterior
              </button>
            )}
            {isAuthenticated && (
              <button
                role="menuitem"
                disabled={busy}
                onClick={() => dialogRef.current?.showModal()}
                className="text-left px-3 py-2 rounded hover:bg-red-900/40 text-red-300 disabled:opacity-50"
              >
                Desconectar YouTube Music…
              </button>
            )}
          </div>
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="rounded-lg bg-gray-800 text-white p-6 max-w-sm backdrop:bg-black/70"
        onClose={() => undefined}
      >
        <h2 className="text-lg font-bold mb-2">¿Desconectar YouTube Music?</h2>
        <p className="text-sm text-gray-300 mb-5">
          Se borrarán las cookies guardadas en el servidor y dejarás de ver tu biblioteca hasta que vuelvas a
          conectarte.
        </p>
        <div className="flex gap-3">
          <button
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="flex-1 px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600"
          >
            Cancelar
          </button>
          <button onClick={confirmLogout} className="flex-1 px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700">
            Desconectar
          </button>
        </div>
      </dialog>
    </div>
  )
}
