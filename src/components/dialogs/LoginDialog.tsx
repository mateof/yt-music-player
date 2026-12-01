import { useEffect, useState } from 'react'
import { ExternalLink, History, Info, KeyRound, LogIn, Plug, Smartphone } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { getErrorMessage, login, restoreAuth } from '../../services/api'
import { EXTENSION_RELEASES_URL, connectWithExtension, detectExtension } from '../../services/connectExtension'
import { useApp } from '../../context/AppContext'
import { Dialog, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { isGoogleLoginAvailable, loginWithGoogle } from '../../native/ytLogin'
import { PUBLIC_WEB_URL } from '../../services/party'

const EXTENSION_URL = EXTENSION_RELEASES_URL

/** Texto recibido por el share target (Cookie-Editor → Compartir → YT Music Player). */
let sharedText: string | null = null
export function setSharedLoginText(text: string): void {
  sharedText = text
}

export function LoginDialog() {
  const { t } = useTranslation('dialogs')
  const app = useApp()
  const [extVersion, setExtVersion] = useState<string | null>(null)
  const ext = { available: extVersion !== null, version: extVersion }
  const [raw, setRaw] = useState('')
  const [busy, setBusy] = useState<null | 'paste' | 'ext' | 'restore' | 'google'>(null)
  const [error, setError] = useState<string | null>(null)
  // El login de Google en la app no salió: se ofrecen las alternativas (bloqueado por Google, cancelado o error)
  const [googleHelp, setGoogleHelp] = useState<null | 'blocked' | 'other'>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (app.loginOpen) {
      detectExtension().then(setExtVersion)
      setError(null)
      if (sharedText) {
        setRaw(sharedText)
        sharedText = null
      }
    }
  }, [app.loginOpen])

  const done = async (message: string) => {
    toast(message, 'success')
    await app.refreshAuth()
    setRaw('')
    app.closeLogin()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (raw.trim().length < 10) {
      setError(t('login.pasteFirst'))
      return
    }
    setBusy('paste')
    setError(null)
    try {
      const r = await login(raw)
      await done(r.message || t('login.saved'))
    } catch (err) {
      setError(getErrorMessage(err, t('login.error')))
    } finally {
      setBusy(null)
    }
  }

  const connectExtension = async () => {
    setBusy('ext')
    setError(null)
    setPending(false)
    const r = await connectWithExtension(() => setPending(true))
    setBusy(null)
    setPending(false)
    if (r.ok) await done(r.message || t('login.extConnected'))
    else setError(r.message)
  }

  // App Android: WebView nativa de Google → cookies → POST /api/auth/login (como la extensión)
  const native = isGoogleLoginAvailable()
  const connectGoogle = async () => {
    setBusy('google')
    setError(null)
    setGoogleHelp(null)
    const r = await loginWithGoogle()
    setBusy(null)
    if (r.ok) return done(r.message)
    if (r.native) setGoogleHelp(r.blocked ? 'blocked' : 'other')
    if (!r.cancelled && !r.blocked) setError(r.message)
  }

  const restore = async () => {
    setBusy('restore')
    setError(null)
    try {
      const r = await restoreAuth()
      await done(r.message || t('login.restored'))
    } catch (err) {
      setError(getErrorMessage(err, t('login.restoreError')))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open={app.loginOpen}
      onClose={app.closeLogin}
      title={t('login.title')}
      description={t('login.description')}
      wide
      dismissible={busy === null}
    >
      <div className="space-y-5">
        {native && (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <button type="button" className="btn btn-primary w-full" onClick={connectGoogle} disabled={busy !== null} autoFocus>
              {busy === 'google' ? <Spinner className="size-4 !text-on-accent" /> : <LogIn className="size-4" aria-hidden />} {t('login.google')}
            </button>
            <p className="text-xs text-muted mt-2">{t('login.googleHelp')}</p>
            {googleHelp && (
              <div role="status" className="mt-3 rounded-xl border border-line/60 bg-surface p-3 text-sm">
                <p className="font-semibold flex items-start gap-2"><Info className="size-4 mt-0.5 shrink-0 text-accent" aria-hidden /> {t(googleHelp === 'blocked' ? 'login.googleAlt.blockedTitle' : 'login.googleAlt.otherTitle')}</p>
                <p className="text-muted mt-1">{t('login.googleAlt.intro')}</p>
                <ul className="mt-2 space-y-2 text-muted list-disc pl-5">
                  <li>
                    <Trans t={t} i18nKey="login.googleAlt.extension" components={{
                      strong: <strong className="text-fg" />,
                      ext: <a href={EXTENSION_URL} target="_blank" rel="noreferrer" className="text-accent underline" />,
                      web: <a href={PUBLIC_WEB_URL} target="_blank" rel="noreferrer" className="text-accent underline" />,
                    }} />
                  </li>
                  <li><Trans t={t} i18nKey="login.googleAlt.cookies" components={{ strong: <strong className="text-fg" /> }} /></li>
                </ul>
                <p className="text-xs text-subtle mt-2">{t('login.googleAlt.retry')}</p>
              </div>
            )}
          </div>
        )}

        {ext.available && (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <p className="text-sm font-semibold flex items-center gap-2"><Plug className="size-4 text-accent" aria-hidden /> {t('login.extDetected')} {ext.version && <span className="text-muted font-normal">v{ext.version}</span>}</p>
            <p className="text-xs text-muted mt-1">{t('login.extHelp')}</p>
            <button type="button" className="btn btn-primary mt-3" onClick={connectExtension} disabled={busy !== null} autoFocus>
              {busy === 'ext' ? <Spinner className="size-4 !text-on-accent" /> : <Plug className="size-4" aria-hidden />} {t('login.extConnect')}
            </button>
            {pending && <p role="status" className="text-sm text-fg mt-2">{t('login.extPending')}</p>}
          </div>
        )}

        {app.authStatus?.can_restore && (
          <button type="button" className="btn btn-secondary w-full" onClick={restore} disabled={busy !== null}>
            {busy === 'restore' ? <Spinner className="size-4" /> : <History className="size-4" aria-hidden />} {t('login.restore')}
          </button>
        )}

        <form onSubmit={submit} className="space-y-2">
          <label htmlFor="login-raw" className="label flex items-center gap-2"><KeyRound className="size-4 text-muted" aria-hidden /> {t('login.pasteLabel')}</label>
          <textarea
            id="login-raw"
            className="input font-mono text-xs min-h-36"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={t('login.pastePlaceholder')}
            spellCheck={false}
            autoComplete="off"
            aria-describedby="login-help login-error"
            autoFocus={!ext.available && !native}
          />
          <p id="login-help" className="hint">{t('login.pasteHelp')}</p>
          <p id="login-error" role="alert" className={`text-sm text-danger ${error ? '' : 'sr-only'}`}>{error}</p>
          <div className="flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={busy !== null}>
              {busy === 'paste' && <Spinner className="size-4 !text-on-accent" />} {t('login.save')}
            </button>
          </div>
        </form>

        <details className="group rounded-2xl border border-line/60 bg-surface2/50 p-4">
          <summary className="cursor-pointer text-sm font-semibold">{t('login.desktop.title')}</summary>
          <ol className="mt-3 text-sm text-muted list-decimal pl-5 space-y-1">
            <li><Trans t={t} i18nKey="login.desktop.step1" components={{ link: <a href="https://music.youtube.com" target="_blank" rel="noreferrer" className="text-accent underline" /> }} /></li>
            <li>{t('login.desktop.step2')}</li>
            <li><Trans t={t} i18nKey="login.desktop.step3" components={{ code: <code /> }} /></li>
            <li>{t('login.desktop.step4')}</li>
          </ol>
        </details>

        <details className="group rounded-2xl border border-line/60 bg-surface2/50 p-4" open={!ext.available}>
          <summary className="cursor-pointer text-sm font-semibold flex items-center gap-2"><Smartphone className="size-4" aria-hidden /> {t('login.mobile.title')}</summary>
          <div className="mt-3 space-y-3 text-sm text-muted">
            <p>
              <a href={EXTENSION_URL} target="_blank" rel="noreferrer" className="text-accent underline inline-flex items-center gap-1">{t('login.mobile.install')} <ExternalLink className="size-3.5" aria-hidden /></a>
              {' '}{t('login.mobile.installHelp')}
            </p>
            <div>
              <p className="font-semibold text-fg">{t('login.mobile.firefoxTitle')}</p>
              <ol className="list-decimal pl-5 space-y-1 mt-1">
                <li>{t('login.mobile.step1')}</li>
                <li>{t('login.mobile.step2')}</li>
                <li>{t('login.mobile.step3')}</li>
                <li>{t('login.mobile.step4')}</li>
              </ol>
            </div>
            <p className="rounded-xl bg-accent/10 p-3 text-fg"><Trans t={t} i18nKey="login.mobile.tip" components={{ strong: <strong />, em: <em /> }} /></p>
          </div>
        </details>
      </div>
    </Dialog>
  )
}
