import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Fingerprint, LogOut } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { HealthInfo, createPublicClient, getErrorMessage, setBackendUrl } from '../../services/api'
import { isSessionToken, loginWithPasskey, logoutSession, storeSessionToken } from '../../services/passkeys'
import { Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { usePasskeyErrorMessage, usePasskeySupport } from './PasskeySettings'

/** ¿El servidor de `url` admite passkeys? (consulta /api/health con un pequeño retardo al escribir) */
function useServerHasPasskeys(url: string): boolean {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    setOk(false)
    if (!/^https?:\/\/.+/i.test(url.trim())) return
    const ctrl = new AbortController()
    const id = window.setTimeout(() => {
      createPublicClient(url).get<HealthInfo>('/api/health', { signal: ctrl.signal, timeout: 5000 })
        .then((r) => setOk(!!r.data.features?.includes('passkeys')))
        .catch(() => setOk(false))
    }, 500)
    return () => {
      window.clearTimeout(id)
      ctrl.abort()
    }
  }, [url])
  return ok
}

/**
 * Pantalla de conexión: "Entrar con passkey" en el servidor escrito en el formulario.
 * El token de sesión devuelto se guarda como token de API; si ya hay una sesión, permite cerrarla (revoca el token).
 */
export function PasskeyLogin({ url, onToken }: { url: string; onToken?: (token: string) => void }) {
  const { t } = useTranslation('passkeys')
  const app = useApp()
  const support = usePasskeySupport()
  const errorMessage = usePasskeyErrorMessage()
  const available = useServerHasPasskeys(url)
  const [busy, setBusy] = useState(false)
  const [session, setSession] = useState(isSessionToken)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const login = async () => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true)
    try {
      const res = await loginWithPasskey(url, ctrl.signal)
      setBackendUrl(url)
      storeSessionToken(res.token)
      onToken?.(res.token)
      setSession(true)
      app.refreshBackend()
      toast(t('loggedIn', { name: res.user.name }), 'success')
    } catch (e) {
      const msg = errorMessage(e)
      if (msg) toast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const logout = async () => {
    setBusy(true)
    try {
      await logoutSession()
      toast(t('loggedOut'), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('errors.logout')), 'error')
    } finally {
      onToken?.('')
      setSession(false)
      setBusy(false)
      app.refreshBackend()
    }
  }

  if (session) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface2/70 p-3 text-sm">
        <Fingerprint className="size-5 text-accent shrink-0" aria-hidden />
        <p className="flex-1 min-w-40">{t('sessionActive')}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={logout} disabled={busy}>
          {busy ? <Spinner className="size-4" /> : <LogOut className="size-4" aria-hidden />} {t('logout')}
        </button>
      </div>
    )
  }
  if (!available || !support?.webauthn) return null
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-secondary" onClick={login} disabled={busy} aria-describedby="passkey-login-hint">
        {busy ? <Spinner className="size-4" label={t('signingIn')} /> : <Fingerprint className="size-4" aria-hidden />} {t('signIn')}
      </button>
      <p id="passkey-login-hint" className="hint m-0">{t('signInHint')}</p>
    </div>
  )
}
