import { FormEvent, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Fingerprint, KeyRound, LogOut, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { getApiToken, getErrorMessage } from '../../services/api'
import {
  PasskeyError, PasskeyInfo, PasskeySupport, defaultPasskeyName, deletePasskey, getPasskeySupport, isSessionToken, listPasskeys, logoutSession, registerPasskey,
} from '../../services/passkeys'
import { formatDateTime, timeAgo } from '../../i18n/format'
import { ConfirmDialog } from '../../components/dialogs/dialogs'
import { EmptyState, ErrorBox, SkeletonRows, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { SettingsCard } from '../SettingsCard'

export function usePasskeySupport(): PasskeySupport | null {
  const [support, setSupport] = useState<PasskeySupport | null>(null)
  useEffect(() => {
    let alive = true
    getPasskeySupport().then((s) => { if (alive) setSupport(s) })
    return () => { alive = false }
  }, [])
  return support
}

/** Mensaje traducido para un error de passkey o del servidor. */
export function usePasskeyErrorMessage() {
  const { t } = useTranslation('passkeys')
  return (e: unknown): string | null => {
    if (e instanceof PasskeyError) {
      if (e.code === 'cancelled') return null
      return t(`errors.${e.code}`)
    }
    return getErrorMessage(e, t('errors.unknown'))
  }
}

/** Ajustes → Passkeys: registrar, listar y borrar las passkeys del usuario del token. */
export function PasskeySettings() {
  const { t } = useTranslation('passkeys')
  const app = useApp()
  const support = usePasskeySupport()
  const errorMessage = usePasskeyErrorMessage()
  const nameId = useId()
  const hintId = useId()
  const [items, setItems] = useState<PasskeyInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(defaultPasskeyName)
  const [busy, setBusy] = useState(false)
  const [toDelete, setToDelete] = useState<PasskeyInfo | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const hasToken = !!getApiToken()
  const openMode = app.me?.auth_mode === 'open'
  const session = isSessionToken()

  const load = () => {
    setError(null)
    listPasskeys().then(setItems).catch((e) => setError(getErrorMessage(e)))
  }
  useEffect(() => {
    if (hasToken && !openMode) load()
  }, [hasToken, openMode, app.backendUrl])

  if (!app.hasFeature('passkeys')) return null

  const register = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const created = await registerPasskey(name.trim() || defaultPasskeyName())
      toast(t('registered', { name: created.name }), 'success')
      load()
    } catch (err) {
      const msg = errorMessage(err)
      if (msg) toast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!toDelete) return
    try {
      await deletePasskey(toDelete.id)
      toast(t('deleted', { name: toDelete.name }), 'success')
      load()
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    }
  }

  const logout = async () => {
    try {
      await logoutSession()
      toast(t('loggedOut'), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('errors.logout')), 'error')
    } finally {
      app.refreshBackend()
    }
  }

  const canRegister = !!support?.webauthn && hasToken && !openMode

  return (
    <SettingsCard id="passkeys" title={t('title')} icon={KeyRound} description={t('description')}>
      {!hasToken || openMode ? (
        <p className="text-sm text-muted">{openMode ? t('needsMultiUser') : t('needsToken')}</p>
      ) : (
        <>
          {support && !support.webauthn && <p role="status" className="text-sm text-warning mb-3">{t('unsupported')}</p>}
          {support?.webauthn && support.platform === false && <p className="hint mb-3">{t('noPlatform')}</p>}

          <form onSubmit={register} className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-48">
              <label htmlFor={nameId} className="label">{t('nameLabel')}</label>
              <input id={nameId} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" aria-describedby={hintId} disabled={!canRegister} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={!canRegister || busy}>
              {busy ? <Spinner className="size-4 !text-current" label={t('creating')} /> : <Plus className="size-4" aria-hidden />} {t('create')}
            </button>
            <p id={hintId} className="hint w-full">{t('nameHint')}</p>
          </form>

          <h3 className="text-sm font-semibold mt-5 mb-2">{t('listTitle')}</h3>
          {error ? <ErrorBox onRetry={load}>{error}</ErrorBox> : !items ? <SkeletonRows count={2} /> : items.length === 0 ? (
            <EmptyState icon={<Fingerprint />} title={t('emptyTitle')}>{t('emptyText')}</EmptyState>
          ) : (
            <ul className="divide-y divide-line/50 rounded-2xl border border-line/60" aria-label={t('listTitle')}>
              {items.map((pk) => (
                <li key={pk.id} className="flex items-center gap-3 p-3">
                  <span className="grid place-items-center size-9 rounded-xl bg-surface2 text-muted shrink-0" aria-hidden><Fingerprint className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate">{pk.name}</p>
                    <p className="text-xs text-muted">
                      {t('createdAt', { date: formatDateTime(pk.created_at) })}
                      {' · '}
                      {pk.last_used ? t('lastUsed', { when: timeAgo(pk.last_used) }) : t('neverUsed')}
                    </p>
                  </div>
                  <button type="button" className="icon-btn icon-btn-sm text-danger" onClick={() => setToDelete(pk)} aria-label={t('deleteLabel', { name: pk.name })} title={t('deleteLabel', { name: pk.name })}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {session && (
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl bg-surface2/70 p-3 text-sm">
          <p className="flex-1 min-w-48">{t('sessionActive')}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmLogout(true)}><LogOut className="size-4" aria-hidden /> {t('logout')}</button>
        </div>
      )}

      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title={t('deleteTitle')} confirmLabel={t('deleteConfirm')} danger>
        <p>{t('deleteText', { name: toDelete?.name ?? '' })}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirmLogout} onClose={() => setConfirmLogout(false)} onConfirm={logout} title={t('logoutTitle')} confirmLabel={t('logout')}>
        <p>{t('logoutText')}</p>
      </ConfirmDialog>
    </SettingsCard>
  )
}
