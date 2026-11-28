import { ReactNode, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AppWindow, Bell, CheckCircle2, Copy, Eye, EyeOff, HardDrive, Laptop, Link2, LogIn, Music4, Palette, Plug, RefreshCw, Server, Smartphone, Sparkles, Unplug,
} from 'lucide-react'
import {
  CacheStats, NotificationSettings, ScrobblingSettings, ServerSettings, SubsonicInfo,
  cleanupCache, clearCache, disconnectLastfm, getApiToken, getBackendUrl, getCacheStats, getErrorMessage,
  getLastfmAuthUrl, getNotificationSettings, getScrobbling, getServerSettings, getSubsonicInfo, isMixedContent, regenerateSubsonicPassword,
  saveCacheSettings, saveNotificationSettings, saveScrobbling, saveServerSettings, setApiToken, setBackendUrl, testConnection, testNotifications, timeAgo,
} from '../services/api'
import { useApp } from '../context/AppContext'
import { ColorScheme, THEMES, useTheme } from '../theme/theme'
import { isIOS, useAudioSettings } from '../player/audioSettings'
import { usePwaInstall } from '../pwa/install'
import { EqualizerPanel } from '../components/player/EqualizerPanel'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { PageTitle, Slider, Spinner, Switch, copyText } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { toast } from '../ui/toast'
import { ConnectSettings } from '../features/connect/ConnectSettings'
import { MonitorSpeaker } from 'lucide-react'
import { KeyRound, Rss } from 'lucide-react'
import { PasskeyLogin } from '../features/passkeys/PasskeyLogin'
import { PasskeySettings } from '../features/passkeys/PasskeySettings'
import { FeedSettings } from '../features/feeds/FeedSettings'

const SECTIONS = [
  { id: 'connection', label: 'Conexión', icon: Server },
  { id: 'appearance', label: 'Apariencia', icon: Palette },
  { id: 'playback', label: 'Reproducción', icon: Music4 },
  { id: 'youtube', label: 'YouTube Music', icon: Plug },
  { id: 'scrobbling', label: 'Scrobbling', icon: Sparkles },
  { id: 'subsonic', label: 'Apps de música', icon: Link2 },
  { id: 'app', label: 'App', icon: AppWindow },
  { id: 'connect', label: 'Connect', icon: MonitorSpeaker, feature: 'connect' },
  { id: 'passkeys', label: 'Passkeys', icon: KeyRound, feature: 'passkeys' },
  { id: 'feeds', label: 'RSS y M3U', icon: Rss, feature: 'feeds' },
  { id: 'server', label: 'Servidor', icon: HardDrive, admin: true },
  { id: 'notifications', label: 'Notificaciones', icon: Bell, admin: true },
] as const

function Card({ id, title, description, children, icon: Icon }: { id: string; title: string; description?: ReactNode; children: ReactNode; icon: typeof Server }) {
  return (
    <section id={`settings-${id}`} aria-labelledby={`h-${id}`} className="card p-5 sm:p-6 scroll-mt-24">
      <div className="flex items-start gap-3 mb-4">
        <span className="grid place-items-center size-10 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><Icon className="size-5" /></span>
        <div>
          <h2 id={`h-${id}`} className="text-lg font-bold">{title}</h2>
          {description && <p className="text-sm text-muted mt-0.5">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

// ---------- Conexión ----------
function ConnectionSection() {
  const app = useApp()
  const [url, setUrl] = useState(getBackendUrl())
  const [token, setToken] = useState(getApiToken())
  const [showToken, setShowToken] = useState(false)
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  const test = async () => {
    setTesting(true)
    setResult(await testConnection(url, token))
    setTesting(false)
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    setBackendUrl(url)
    setApiToken(token)
    app.refreshBackend()
    toast('Conexión guardada', 'success')
  }

  return (
    <Card id="connection" title="Conexión" icon={Server} description="Servidor backend (yt-music-player-server) y token de acceso.">
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="s-url" className="label">URL del servidor</label>
          <input id="s-url" className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://musica.midominio.com" required />
          {isMixedContent(url) && <p className="hint text-warning">Esta página es HTTPS y la URL es HTTP: el navegador bloqueará las peticiones. Usa HTTPS (proxy inverso).</p>}
        </div>
        <div>
          <label htmlFor="s-token" className="label">Token de acceso</label>
          <div className="flex gap-2">
            <input id="s-token" className="input font-mono" type={showToken ? 'text' : 'password'} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" placeholder="Vacío si el servidor no usa API_TOKEN" />
            <button type="button" className="icon-btn" onClick={() => setShowToken(!showToken)} aria-label={showToken ? 'Ocultar token' : 'Mostrar token'} aria-pressed={showToken}>{showToken ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}</button>
          </div>
        </div>
        {result && <p role="status" className={`text-sm ${result.ok ? 'text-success' : 'text-danger'}`}>{result.message}</p>}
        <PasskeyLogin url={url} onToken={setToken} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={test} disabled={testing}>{testing && <Spinner className="size-4" />} Probar conexión</button>
          <button type="submit" className="btn btn-primary">Guardar</button>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-sm">
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">App</dt><dd className="font-semibold">v{__APP_VERSION__}</dd></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">Servidor</dt><dd className="font-semibold">{app.health ? `v${app.health.version}` : '—'}</dd></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">yt-dlp</dt><dd className="font-semibold truncate">{app.health?.ytdlp_version ?? '—'}</dd></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">Usuario</dt><dd className="font-semibold truncate">{app.me?.name ?? '—'}{app.me?.is_admin ? ' (admin)' : ''}</dd></div>
        </dl>
      </form>
    </Card>
  )
}

// ---------- Apariencia ----------
function AppearanceSection() {
  const t = useTheme()
  const sysLabel = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
  const schemes: Array<{ id: ColorScheme; label: string; icon: typeof Laptop }> = [
    { id: 'system', label: `Sistema (ahora ${sysLabel})`, icon: Laptop },
    { id: 'light', label: 'Claro', icon: Palette },
    { id: 'dark', label: 'Oscuro', icon: Palette },
  ]
  return (
    <Card id="appearance" title="Apariencia" icon={Palette} description="Tema, colores y efectos visuales.">
      <fieldset>
        <legend className="label">Modo</legend>
        <div className="flex flex-wrap gap-2">
          {schemes.map((s) => (
            <label key={s.id} className="chip cursor-pointer has-[:checked]:bg-fg has-[:checked]:text-bg has-[:checked]:border-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <input type="radio" name="scheme" className="sr-only" checked={t.scheme === s.id} onChange={() => t.setScheme(s.id)} />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">Tema de color</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {THEMES.map((th) => (
            <label key={th.id} className={`relative flex items-center gap-3 rounded-2xl border p-3 cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${t.theme === th.id && !t.dynamic ? 'border-accent bg-accent/10' : 'border-line/60 hover:bg-surface2'}`}>
              <input type="radio" name="theme" className="sr-only" checked={t.theme === th.id && !t.dynamic} onChange={() => { t.setTheme(th.id); t.setDynamic(false) }} />
              <span className="size-8 rounded-full shrink-0 shadow-soft" style={{ background: th.swatch }} aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{th.name}</span>
                {th.description && <span className="block text-[11px] text-muted leading-tight">{th.description}</span>}
              </span>
              {t.theme === th.id && !t.dynamic && <CheckCircle2 className="absolute top-2 right-2 size-4 text-accent" aria-hidden />}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 divide-y divide-line/50">
        <Switch checked={t.dynamic} onChange={t.setDynamic} label="Color dinámico" description="Tiñe la interfaz con el color de la carátula que suena." />
        <Switch checked={t.effects} onChange={t.setEffects} label="Efectos visuales" description="Desenfoques, fondos animados y transiciones. Desactívalo en equipos lentos." />
        <Switch checked={t.visualizer} onChange={t.setVisualizer} label="Visualizador de audio" description="Barras animadas en Ahora suena (requiere procesado de audio)." />
      </div>
    </Card>
  )
}

// ---------- Reproducción ----------
function PlaybackSection() {
  const [s, update] = useAudioSettings()
  return (
    <Card id="playback" title="Reproducción" icon={Music4} description="Calidad de escucha, transiciones y sincronización.">
      <div className="divide-y divide-line/50">
        <Switch
          checked={s.processing}
          onChange={(v) => { update({ processing: v }); if (!v) toast('Recarga la página para desactivar del todo el procesado de audio', 'info') }}
          label="Procesado de audio"
          description={`Necesario para normalizar volumen por encima del 100 %, el ecualizador, el crossfade suave y el visualizador.${isIOS() ? ' En iPhone/iPad puede cortar el audio con la pantalla bloqueada.' : ''}`}
        />
        <Switch checked={s.normalize} onChange={(v) => update({ normalize: v })} label="Normalizar volumen" description="Iguala el volumen entre canciones usando los datos de YouTube Music." />
        <div className="py-3">
          <label htmlFor="xfade" className="block text-sm font-medium">Fundido entre canciones: <span className="text-accent">{s.crossfade ? `${s.crossfade} s` : 'desactivado'}</span></label>
          <p className="text-xs text-muted mt-0.5 mb-2">Mezcla el final de una canción con el principio de la siguiente.</p>
          <Slider id="xfade" min={0} max={12} step={1} value={s.crossfade} onChange={(v) => update({ crossfade: v })} label="Segundos de fundido" valueText={s.crossfade ? `${s.crossfade} segundos` : 'Desactivado'} accent className="max-w-sm" />
        </div>
        <Switch checked={s.gapless} onChange={(v) => update({ gapless: v })} label="Reproducción sin huecos" description="Precarga la siguiente canción para empalmarla sin silencio." />
        <Switch checked={s.sponsorBlock} onChange={(v) => update({ sponsorBlock: v })} label="Saltar partes no musicales" description="Usa SponsorBlock para saltar intros habladas y otras partes sin música en vídeos." />
        <Switch checked={s.syncServer} onChange={(v) => update({ syncServer: v })} label="Sincronizar con el servidor" description="Guarda posiciones de podcasts, historial y cola para continuar en otro dispositivo." />
      </div>
      <div className="mt-4 pt-4 border-t border-line/50">
        <h3 className="font-semibold mb-1">Ecualizador</h3>
        <EqualizerPanel />
      </div>
    </Card>
  )
}

// ---------- YouTube Music ----------
function YouTubeSection() {
  const app = useApp()
  const [confirm, setConfirm] = useState(false)
  const s = app.authStatus
  return (
    <Card id="youtube" title="YouTube Music" icon={Plug} description="Sesión usada para tu biblioteca, Me gusta, historial y podcasts.">
      <p className="text-sm">
        Estado: <strong className={s?.authenticated ? 'text-success' : s?.expired ? 'text-warning' : 'text-muted'}>{s?.authenticated ? 'Conectado' : s?.expired ? 'Cookies caducadas' : 'Sin conectar'}</strong>
        {s?.last_check && <span className="text-muted"> · comprobado {timeAgo(s.last_check)}</span>}
      </p>
      <div className="flex flex-wrap gap-2 mt-4">
        <button type="button" className="btn btn-primary" onClick={app.requestLogin}><LogIn className="size-4" aria-hidden /> {s?.authenticated ? 'Actualizar cookies' : 'Conectar'}</button>
        <button type="button" className="btn btn-secondary" onClick={async () => { const r = await app.checkCookies(); toast(r?.authenticated ? 'Las cookies son válidas' : 'Las cookies no funcionan', r?.authenticated ? 'success' : 'error') }}><RefreshCw className="size-4" aria-hidden /> Comprobar ahora</button>
        {s?.authenticated && <button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}><Unplug className="size-4" aria-hidden /> Desconectar</button>}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger title="¿Desconectar YouTube Music?" confirmLabel="Desconectar" onConfirm={async () => {
        await app.logoutYt()
        toast('YouTube Music desconectado', 'info')
      }}>
        Se borrarán las credenciales guardadas en el servidor.
      </ConfirmDialog>
    </Card>
  )
}

// ---------- Scrobbling ----------
function ScrobblingSection() {
  const [data, setData] = useState<ScrobblingSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lbToken, setLbToken] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getScrobbling().then(setData).catch((e) => setError(getErrorMessage(e)))
  }, [])

  const save = async (changes: Parameters<typeof saveScrobbling>[0]) => {
    setBusy(true)
    try {
      setData(await saveScrobbling(changes))
      toast('Scrobbling actualizado', 'success')
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const connectLastfm = async () => {
    try {
      const callback = `${window.location.origin}${window.location.pathname}?lastfm-callback=1`
      window.location.href = await getLastfmAuthUrl(callback)
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo iniciar la conexión con Last.fm'), 'error')
    }
  }

  return (
    <Card id="scrobbling" title="Scrobbling" icon={Sparkles} description="Registra lo que escuchas en ListenBrainz o Last.fm (al pasar la mitad de la canción o 4 minutos).">
      {error && <p className="text-sm text-danger">{error}</p>}
      {!data && !error && <Spinner />}
      {data && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-line/60 p-4">
            <h3 className="font-semibold">ListenBrainz</h3>
            <p className="text-xs text-muted mt-0.5">{data.listenbrainz.configured ? 'Token configurado.' : 'Obtén tu token en listenbrainz.org/settings.'}</p>
            <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); save({ listenbrainz_token: lbToken, listenbrainz_enabled: true }); setLbToken('') }}>
              <label htmlFor="lb-token" className="sr-only">Token de ListenBrainz</label>
              <input id="lb-token" className="input font-mono text-xs" type="password" value={lbToken} onChange={(e) => setLbToken(e.target.value)} placeholder={data.listenbrainz.configured ? '•••••• (guardado)' : 'Token de usuario'} autoComplete="off" />
              <button type="submit" className="btn btn-secondary shrink-0" disabled={busy || !lbToken}>Guardar</button>
            </form>
            {data.listenbrainz.configured && <Switch checked={data.listenbrainz.enabled} onChange={(v) => save({ listenbrainz_enabled: v })} label="Enviar a ListenBrainz" />}
          </div>
          <div className="rounded-2xl border border-line/60 p-4">
            <h3 className="font-semibold">Last.fm</h3>
            {!data.lastfm.available ? (
              <p className="text-xs text-muted mt-1">No disponible: el administrador debe definir <code>LASTFM_API_KEY</code> y <code>LASTFM_API_SECRET</code> en el servidor.</p>
            ) : data.lastfm.configured ? (
              <>
                <p className="text-xs text-muted mt-0.5">Conectado como <strong className="text-fg">{data.lastfm.username}</strong>.</p>
                <Switch checked={data.lastfm.enabled} onChange={(v) => save({ lastfm_enabled: v })} label="Enviar a Last.fm" />
                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await disconnectLastfm(); setData(await getScrobbling()) }}>Desconectar</button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted mt-0.5">Te llevará a last.fm para autorizar la app y volverás aquí.</p>
                <button type="button" className="btn btn-primary mt-3" onClick={connectLastfm}>Conectar con Last.fm</button>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

// ---------- Subsonic ----------
function SubsonicSection() {
  const app = useApp()
  const [info, setInfo] = useState<SubsonicInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    getSubsonicInfo().then(setInfo).catch((e) => setError(getErrorMessage(e, 'El servidor no tiene API Subsonic')))
  }, [app.backendUrl])

  const serverUrl = info?.server_url_hint || app.backendUrl
  const Row = ({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) => (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-2">
        <input readOnly className="input font-mono text-xs" type={secret && !show ? 'password' : 'text'} value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        {secret && <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>{show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}</button>}
        <button type="button" className="icon-btn" onClick={async () => toast((await copyText(value)) ? `${label} copiado` : 'No se pudo copiar')} aria-label={`Copiar ${label}`}><Copy className="size-5" aria-hidden /></button>
      </div>
    </div>
  )

  return (
    <Card id="subsonic" title="Apps de música (Subsonic)" icon={Link2} description="Escucha la biblioteca descargada en el servidor con apps como Symfonium, Feishin, DSub, Substreamer o Amperfy. Cada carpeta del servidor aparece como playlist.">
      {error && <p className="text-sm text-muted">{error}</p>}
      {info && (
        <div className="space-y-3">
          <Row label="Servidor" value={serverUrl} />
          <Row label="Usuario" value={info.username} />
          {info.password ? <Row label="Contraseña" value={info.password} secret /> : <p className="text-sm text-muted">{info.uses_token_as_password ? 'Usa tu token de acceso como contraseña.' : 'Genera una contraseña Subsonic para tu usuario.'}</p>}
          <p className="hint">La contraseña Subsonic es distinta de tu token de API: las apps la envían en las URL, así tu token no queda expuesto.</p>
          <button type="button" className="btn btn-secondary" onClick={() => (info.password ? setConfirm(true) : regenerateSubsonicPassword().then((p) => setInfo({ ...info, password: p })))}><RefreshCw className="size-4" aria-hidden /> {info.password ? 'Regenerar contraseña' : 'Generar contraseña'}</button>
        </div>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="¿Regenerar la contraseña Subsonic?" confirmLabel="Regenerar" onConfirm={async () => {
        const p = await regenerateSubsonicPassword()
        setInfo((i) => i && { ...i, password: p })
        setShow(true)
        toast('Contraseña regenerada: actualízala en tus apps', 'success')
      }}>
        La contraseña anterior dejará de funcionar en todas tus apps Subsonic.
      </ConfirmDialog>
    </Card>
  )
}

// ---------- App (PWA) ----------
function AppSection() {
  const { canInstall, standalone, install, platform } = usePwaInstall()
  return (
    <Card id="app" title="App" icon={AppWindow} description="Instálala para abrirla como una app, con controles multimedia del sistema y modo sin conexión.">
      {standalone ? (
        <p className="text-sm text-success inline-flex items-center gap-2"><CheckCircle2 className="size-4" aria-hidden /> Estás usando la app instalada.</p>
      ) : canInstall ? (
        <button type="button" className="btn btn-primary" onClick={async () => { const r = await install(); toast(r === 'accepted' ? 'App instalada' : 'Instalación cancelada', r === 'accepted' ? 'success' : 'info') }}>
          <Smartphone className="size-4" aria-hidden /> Instalar app
        </button>
      ) : (
        <div className="text-sm text-muted space-y-1">
          {platform === 'ios' && <p>En iPhone/iPad: pulsa <strong>Compartir</strong> → <strong>Añadir a pantalla de inicio</strong> en Safari.</p>}
          {platform === 'safari-mac' && <p>En Safari para Mac: menú <strong>Archivo</strong> → <strong>Añadir al Dock</strong>.</p>}
          {platform === 'firefox-desktop' && <p>Firefox de escritorio no permite instalar webs como apps; usa Chrome, Edge o Safari, o sigue usándola en el navegador.</p>}
          {platform === 'other' && <p>Busca "Instalar app" o "Añadir a pantalla de inicio" en el menú de tu navegador.</p>}
        </div>
      )}
      <p className="text-xs text-muted mt-4">Lo guardado sin conexión está en <TLink to="/offline" className="text-accent underline">Sin conexión</TLink>.</p>
    </Card>
  )
}

// ---------- Servidor (admin) ----------
function ServerSection() {
  const [server, setServer] = useState<ServerSettings | null>(null)
  const [stats, setStats] = useState<CacheStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const reloadStats = () => getCacheStats().then(setStats).catch(() => undefined)
  useEffect(() => {
    getServerSettings().then(setServer).catch(() => undefined)
    reloadStats()
  }, [])

  const saveServer = async (c: Partial<ServerSettings>) => {
    try {
      setServer(await saveServerSettings(c))
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    }
  }
  const saveCache = async (c: Partial<CacheStats['settings']>) => {
    if (!stats) return
    try {
      const r = await saveCacheSettings({ ...stats.settings, ...c })
      setStats({ ...stats, settings: r.settings })
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    }
  }

  return (
    <Card id="server" title="Servidor" icon={HardDrive} description="Ajustes compartidos por todos los usuarios.">
      {server && (
        <div className="divide-y divide-line/50">
          <Switch checked={server.sponsorblock_downloads} onChange={(v) => saveServer({ sponsorblock_downloads: v })} label="Quitar partes no musicales al descargar" description="SponsorBlock en los MP3 descargados al servidor." />
          <div className="py-3">
            <label htmlFor="srv-country" className="label">País por defecto (listas de éxitos)</label>
            <input id="srv-country" className="input max-w-32 uppercase" maxLength={2} defaultValue={server.default_country} onBlur={(e) => e.target.value && e.target.value !== server.default_country && saveServer({ default_country: e.target.value.toUpperCase() })} />
          </div>
        </div>
      )}
      {stats && (
        <div className="mt-4 pt-4 border-t border-line/50">
          <h3 className="font-semibold">Caché de streaming</h3>
          <p className="text-sm text-muted mt-0.5">{stats.file_count} archivos · {stats.total_size_formatted}</p>
          <div className="divide-y divide-line/50">
            <Switch checked={stats.settings.enabled} onChange={(v) => saveCache({ enabled: v })} label="Caché activada" />
            <div className="py-3 grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="c-days" className="label">Días de retención</label>
                <input id="c-days" type="number" min={1} max={365} className="input" defaultValue={stats.settings.retention_days} onBlur={(e) => saveCache({ retention_days: Number(e.target.value) })} />
              </div>
              <div>
                <label htmlFor="c-size" className="label">Tamaño máximo (MB, 0 = sin límite)</label>
                <input id="c-size" type="number" min={0} className="input" defaultValue={stats.settings.max_size_mb ?? 2048} onBlur={(e) => saveCache({ max_size_mb: Number(e.target.value) })} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={async () => { setBusy(true); try { const r = await cleanupCache(); toast(`Limpieza: ${r.deleted} archivos, ${r.freed_formatted} liberados`, 'success') } finally { setBusy(false); reloadStats() } }}>Limpiar caducados</button>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)}>Vaciar caché</button>
          </div>
        </div>
      )}
      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} danger title="¿Vaciar la caché?" confirmLabel="Vaciar" onConfirm={async () => {
        const r = await clearCache()
        toast(`Caché vaciada: ${r.freed_formatted} liberados`, 'success')
        reloadStats()
      }}>
        Las próximas reproducciones tardarán un poco más en empezar.
      </ConfirmDialog>
    </Card>
  )
}

// ---------- Notificaciones (admin) ----------
function NotificationsSection() {
  const [n, setN] = useState<NotificationSettings | null>(null)
  const [botToken, setBotToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getNotificationSettings().then(setN).catch((e) => setError(getErrorMessage(e)))
  }, [])

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!n) return
    setBusy(true)
    try {
      setN(await saveNotificationSettings({ ...n, ...(botToken ? { telegram_bot_token: botToken } : {}) }))
      setBotToken('')
      toast('Notificaciones guardadas', 'success')
    } catch (err) {
      toast(getErrorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card id="notifications" title="Notificaciones" icon={Bell} description="Avisos al terminar descargas o si caducan las cookies (ntfy y/o Telegram).">
      {error && <p className="text-sm text-danger">{error}</p>}
      {n && (
        <form onSubmit={save} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="n-url" className="label">Servidor ntfy</label><input id="n-url" className="input" value={n.ntfy_url} onChange={(e) => setN({ ...n, ntfy_url: e.target.value })} placeholder="https://ntfy.sh" /></div>
            <div><label htmlFor="n-topic" className="label">Tema ntfy</label><input id="n-topic" className="input" value={n.ntfy_topic} onChange={(e) => setN({ ...n, ntfy_topic: e.target.value })} placeholder="mi-musica-1234" /></div>
            <div><label htmlFor="n-bot" className="label">Token del bot de Telegram</label><input id="n-bot" className="input font-mono text-xs" type="password" value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder={n.telegram_configured ? '•••••• (guardado)' : '123456:ABC…'} autoComplete="off" /></div>
            <div><label htmlFor="n-chat" className="label">Chat ID de Telegram</label><input id="n-chat" className="input" value={n.telegram_chat_id} onChange={(e) => setN({ ...n, telegram_chat_id: e.target.value })} /></div>
          </div>
          <div className="divide-y divide-line/50">
            <Switch checked={n.on_job_finished} onChange={(v) => setN({ ...n, on_job_finished: v })} label="Al terminar una descarga" />
            <Switch checked={n.on_cookies_expired} onChange={(v) => setN({ ...n, on_cookies_expired: v })} label="Si caducan las cookies de YouTube Music" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} Guardar</button>
            <button type="button" className="btn btn-secondary" onClick={async () => { try { const r = await testNotifications(); toast(r.message, r.success ? 'success' : 'error') } catch (e) { toast(getErrorMessage(e), 'error') } }}>Enviar prueba</button>
          </div>
        </form>
      )}
    </Card>
  )
}

export function SettingsView() {
  const app = useApp()
  const [params] = useSearchParams()
  const section = params.get('section')

  useEffect(() => {
    if (section) document.getElementById(`settings-${section}`)?.scrollIntoView({ block: 'start' })
  }, [section])

  const visible = SECTIONS.filter((s) => (!('admin' in s && s.admin) || app.isAdmin) && (!('feature' in s) || app.hasFeature(s.feature)))

  return (
    <div>
      <PageTitle>Ajustes</PageTitle>
      <nav aria-label="Secciones de ajustes" className="flex gap-2 overflow-x-auto no-scrollbar pb-4 mb-2 -mx-1 px-1 sticky top-[var(--header-h)] z-10">
        {visible.map((s) => (
          <a key={s.id} href={`#settings-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`settings-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="chip glass">
            <s.icon className="size-4" aria-hidden /> {s.label}
          </a>
        ))}
      </nav>
      <div className="grid gap-6 max-w-4xl">
        <ConnectionSection />
        <AppearanceSection />
        <PlaybackSection />
        <YouTubeSection />
        <ScrobblingSection />
        <SubsonicSection />
        <AppSection />
        <ConnectSettings />
        <PasskeySettings />
        <FeedSettings />
        {app.isAdmin && <ServerSection />}
        {app.isAdmin && <NotificationsSection />}
      </div>
    </div>
  )
}
