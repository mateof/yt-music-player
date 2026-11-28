import { useEffect, useState } from 'react'
import { ExternalLink, History, KeyRound, LogIn, Plug, Smartphone } from 'lucide-react'
import { getErrorMessage, login, restoreAuth } from '../../services/api'
import { EXTENSION_RELEASES_URL, connectWithExtension, detectExtension } from '../../services/connectExtension'
import { useApp } from '../../context/AppContext'
import { Dialog, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { isGoogleLoginAvailable, loginWithGoogle } from '../../native/ytLogin'

const EXTENSION_URL = EXTENSION_RELEASES_URL

/** Texto recibido por el share target (Cookie-Editor → Compartir → YT Music Player). */
let sharedText: string | null = null
export function setSharedLoginText(text: string): void {
  sharedText = text
}

export function LoginDialog() {
  const app = useApp()
  const [extVersion, setExtVersion] = useState<string | null>(null)
  const ext = { available: extVersion !== null, version: extVersion }
  const [raw, setRaw] = useState('')
  const [busy, setBusy] = useState<null | 'paste' | 'ext' | 'restore' | 'google'>(null)
  const [error, setError] = useState<string | null>(null)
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
      setError('Pega las cookies o las cabeceras copiadas de music.youtube.com')
      return
    }
    setBusy('paste')
    setError(null)
    try {
      const r = await login(raw)
      await done(r.message || 'Sesión de YouTube Music guardada')
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo iniciar sesión'))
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
    if (r.ok) await done(r.message || 'Conectado con la extensión')
    else setError(r.message)
  }

  // App Android: WebView nativa de Google → cookies → POST /api/auth/login (como la extensión)
  const native = isGoogleLoginAvailable()
  const connectGoogle = async () => {
    setBusy('google')
    setError(null)
    const r = await loginWithGoogle()
    setBusy(null)
    if (r.ok) await done(r.message)
    else if (!r.cancelled) setError(r.message)
  }

  const restore = async () => {
    setBusy('restore')
    setError(null)
    try {
      const r = await restoreAuth()
      await done(r.message || 'Sesión anterior restaurada')
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo restaurar la sesión anterior'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open={app.loginOpen}
      onClose={app.closeLogin}
      title="Conectar YouTube Music"
      description="Necesario para tu biblioteca, playlists, Me gusta y podcasts. Las credenciales se guardan solo en tu servidor."
      wide
      dismissible={busy === null}
    >
      <div className="space-y-5">
        {native && (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <button type="button" className="btn btn-primary w-full" onClick={connectGoogle} disabled={busy !== null} autoFocus>
              {busy === 'google' ? <Spinner className="size-4 !text-on-accent" /> : <LogIn className="size-4" aria-hidden />} Iniciar sesión con Google
            </button>
            <p className="text-xs text-muted mt-2">Se abre la página de Google dentro de la app. Al terminar, la sesión de YouTube Music se envía a tu servidor y se borra del móvil.</p>
          </div>
        )}

        {ext.available && (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <p className="text-sm font-semibold flex items-center gap-2"><Plug className="size-4 text-accent" aria-hidden /> Extensión detectada {ext.version && <span className="text-muted font-normal">v{ext.version}</span>}</p>
            <p className="text-xs text-muted mt-1">La extensión enviará tu sesión de music.youtube.com directamente al servidor (te pedirá confirmación).</p>
            <button type="button" className="btn btn-primary mt-3" onClick={connectExtension} disabled={busy !== null} autoFocus>
              {busy === 'ext' ? <Spinner className="size-4 !text-on-accent" /> : <Plug className="size-4" aria-hidden />} Conectar con la extensión
            </button>
            {pending && <p role="status" className="text-sm text-fg mt-2">Confirma en la pestaña que abrió la extensión…</p>}
          </div>
        )}

        {app.authStatus?.can_restore && (
          <button type="button" className="btn btn-secondary w-full" onClick={restore} disabled={busy !== null}>
            {busy === 'restore' ? <Spinner className="size-4" /> : <History className="size-4" aria-hidden />} Restaurar sesión anterior
          </button>
        )}

        <form onSubmit={submit} className="space-y-2">
          <label htmlFor="login-raw" className="label flex items-center gap-2"><KeyRound className="size-4 text-muted" aria-hidden /> Pegar cookies o cabeceras</label>
          <textarea
            id="login-raw"
            className="input font-mono text-xs min-h-36"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={'Cookie: SAPISID=…; __Secure-3PAPISID=…\n— o el JSON exportado por Cookie-Editor / EditThisCookie —'}
            spellCheck={false}
            autoComplete="off"
            aria-describedby="login-help login-error"
            autoFocus={!ext.available && !native}
          />
          <p id="login-help" className="hint">Acepta cabeceras completas de una petición, la cadena de cookies o el JSON de Cookie-Editor/EditThisCookie.</p>
          <p id="login-error" role="alert" className={`text-sm text-danger ${error ? '' : 'sr-only'}`}>{error}</p>
          <div className="flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={busy !== null}>
              {busy === 'paste' && <Spinner className="size-4 !text-on-accent" />} Guardar sesión
            </button>
          </div>
        </form>

        <details className="group rounded-2xl border border-line/60 bg-surface2/50 p-4">
          <summary className="cursor-pointer text-sm font-semibold">Desde el ordenador (DevTools)</summary>
          <ol className="mt-3 text-sm text-muted list-decimal pl-5 space-y-1">
            <li>Abre <a href="https://music.youtube.com" target="_blank" rel="noreferrer" className="text-accent underline">music.youtube.com</a> con tu sesión iniciada.</li>
            <li>Abre las herramientas de desarrollo (F12) → pestaña Red (Network).</li>
            <li>Filtra por <code>browse</code>, elige una petición a music.youtube.com y copia las cabeceras de la petición (o solo el valor de <code>Cookie</code>).</li>
            <li>Pégalas arriba y pulsa Guardar.</li>
          </ol>
        </details>

        <details className="group rounded-2xl border border-line/60 bg-surface2/50 p-4" open={!ext.available}>
          <summary className="cursor-pointer text-sm font-semibold flex items-center gap-2"><Smartphone className="size-4" aria-hidden /> Desde el móvil o sin copiar cookies</summary>
          <div className="mt-3 space-y-3 text-sm text-muted">
            <p>
              <a href={EXTENSION_URL} target="_blank" rel="noreferrer" className="text-accent underline inline-flex items-center gap-1">Instala la extensión YT Music Player Connect <ExternalLink className="size-3.5" aria-hidden /></a>
              {' '}(Chrome, Edge y Firefox de escritorio, y Firefox para Android). Con ella aparecerá aquí el botón "Conectar con la extensión".
            </p>
            <div>
              <p className="font-semibold text-fg">Firefox para Android + Cookie-Editor</p>
              <ol className="list-decimal pl-5 space-y-1 mt-1">
                <li>Instala Firefox y la extensión Cookie-Editor.</li>
                <li>Abre music.youtube.com e inicia sesión.</li>
                <li>Cookie-Editor → Exportar → JSON o "Header string".</li>
                <li>Pégalo aquí. En Android también puedes usar Compartir → YT Music Player (si tienes la app instalada).</li>
              </ol>
            </div>
            <p className="rounded-xl bg-accent/10 p-3 text-fg"><strong>Consejo:</strong> inicia sesión en una ventana privada/incógnito, copia las cookies y cierra la ventana <em>sin cerrar sesión</em>. Así las cookies duran mucho más porque el navegador no las rota.</p>
          </div>
        </details>
      </div>
    </Dialog>
  )
}
