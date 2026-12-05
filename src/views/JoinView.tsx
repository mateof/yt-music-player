import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Server, UserPlus } from 'lucide-react'
import { useApp } from '../context/AppContext'
import {
  RegistrationInfo, getApiToken, getBackendUrl, getErrorMessage, getRegistrationInfo, isMixedContent, normalizeBackendUrl, registerAccount, setApiToken, setBackendUrl,
} from '../services/api'
import { ErrorBox, Spinner } from '../ui/primitives'
import { toast } from '../ui/toast'
import { useDocumentTitle } from '../ui/useDocumentTitle'

/**
 * Crear cuenta en un servidor: `#/join?server=<url>&invite=<código>` (enlace de invitación) o desde
 * Ajustes → Conexión si el servidor tiene el registro abierto. Al terminar, la app queda conectada
 * a ese servidor con el token nuevo.
 */
export default function JoinView() {
  const { t } = useTranslation('settings')
  const app = useApp()
  const go = useNavigate()
  const [params] = useSearchParams()
  const invite = params.get('invite')
  const [server, setServer] = useState(params.get('server') || getBackendUrl())
  const [info, setInfo] = useState<RegistrationInfo | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useDocumentTitle(t('join.title'))

  const load = () => {
    setInfo(null)
    setLoadError(null)
    getRegistrationInfo(server, invite)
      .then(setInfo)
      .catch((e) => setLoadError(getErrorMessage(e, t('join.unreachable'))))
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [server, invite])

  const canRegister = !!info?.available && (info.inviteValid || (info.mode === 'open' && !invite))
  const alreadyHere = normalizeBackendUrl(server) === normalizeBackendUrl(getBackendUrl()) && !!getApiToken()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await registerAccount(server, name.trim(), info?.inviteValid ? invite : null)
      setBackendUrl(server)
      setApiToken(r.token)
      app.refreshBackend()
      toast(t('join.done', { name: r.user.name }), 'success', {
        timeout: 12000,
        action: { label: t('join.connectYoutube'), onClick: () => go('/settings?section=youtube') },
      })
      go('/', { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, t('join.failed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-dvh grid place-items-center p-4">
      <div className="card w-full max-w-md p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="grid place-items-center size-11 rounded-2xl bg-accent/15 text-accent"><UserPlus className="size-5" aria-hidden /></span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold">{t('join.title')}</h1>
            <p className="text-sm text-muted truncate flex items-center gap-1"><Server className="size-3.5 shrink-0" aria-hidden /> {server}</p>
          </div>
        </div>

        {!params.get('server') && (
          <div>
            <label htmlFor="join-server" className="label">{t('connection.url')}</label>
            <input id="join-server" className="input" type="url" inputMode="url" defaultValue={server} onBlur={(e) => e.target.value.trim() && setServer(e.target.value.trim())} placeholder={t('connection.urlPlaceholder')} />
            {isMixedContent(server) && <p className="hint text-warning">{t('connection.mixedContent')}</p>}
          </div>
        )}

        {loadError && <ErrorBox onRetry={load}>{loadError}</ErrorBox>}
        {!info && !loadError && <div className="grid place-items-center py-6"><Spinner /></div>}

        {info && !info.available && <p className="text-sm text-muted">{t('join.notAvailable')}</p>}
        {info?.available && invite && !info.inviteValid && <p role="alert" className="text-sm text-danger">{t('join.badInvite')}</p>}
        {info?.available && !invite && info.mode === 'invite' && <p className="text-sm text-muted">{t('join.inviteOnly')}</p>}

        {canRegister && (
          <form onSubmit={submit} className="space-y-4">
            {info?.invite?.note && <p className="text-sm">{t('join.invitedAs', { note: info.invite.note })}</p>}
            {alreadyHere && <p className="hint">{t('join.alreadyConnected')}</p>}
            <div>
              <label htmlFor="join-name" className="label">{t('join.name')}</label>
              <input id="join-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={50} pattern="[A-Za-z0-9._\-]+" autoComplete="username" autoFocus />
              <p className="hint">{t('join.nameHint')}</p>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy || !name.trim()}>
              {busy ? <Spinner className="size-4 !text-on-accent" /> : <UserPlus className="size-4" aria-hidden />} {t('join.create')}
            </button>
            <p className="hint">{t('join.after')}</p>
          </form>
        )}

        <button type="button" className="btn btn-ghost w-full" onClick={() => go('/', { replace: true })}>{t('join.back')}</button>
      </div>
    </main>
  )
}
