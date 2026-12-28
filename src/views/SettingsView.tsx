import { ReactNode, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AppWindow, Bell, CheckCircle2, Copy, Eye, EyeOff, HardDrive, Languages, Laptop, Link2, LogIn, Music4, Palette, Plug, RefreshCw, Server, Smartphone, Sparkles, Unplug,
} from 'lucide-react'
import {
  CacheStats, NotificationSettings, ScrobblingSettings, ServerSettings, SubsonicInfo,
  cleanupCache, clearCache, disconnectLastfm, getApiToken, getBackendUrl, getCacheStats, getErrorMessage,
  getLastfmAuthUrl, getNotificationSettings, getRecognizeSettings, getScrobbling, getServerSettings, saveRecognizeKey, RecognizeSettings, getSubsonicInfo, isMixedContent, regenerateSubsonicPassword,
  saveCacheSettings, saveNotificationSettings, saveScrobbling, saveServerSettings, setApiToken, setBackendUrl, testConnection, testNotifications, timeAgo, DOWNLOAD_BITRATES, DownloadFormat,
} from '../services/api'
import { useApp } from '../context/AppContext'
import { YtdlpVersion } from '../features/ytdlp/YtdlpVersion'
import { LanSearch } from '../features/discovery/LanSearch'
import { ColorScheme, THEMES, useTheme } from '../theme/theme'
import { SkinPicker } from '../components/player/skins/SkinPicker'
import { isIOS, useAudioSettings } from '../player/audioSettings'
import { usePwaInstall } from '../pwa/install'
import { EqualizerPanel } from '../components/player/EqualizerPanel'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { PageTitle, Slider, Spinner, Switch, copyText } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { toast } from '../ui/toast'
import { ConnectSettings } from '../features/connect/ConnectSettings'
import { KeyRound, MonitorSpeaker, Rss } from 'lucide-react'
import { isNativeApp } from '../native/platform'
import { requestUpdateCheck } from '../features/update/AppUpdate'
import { PasskeyLogin } from '../features/passkeys/PasskeyLogin'
import { PasskeySettings } from '../features/passkeys/PasskeySettings'
import { FeedSettings } from '../features/feeds/FeedSettings'
import { StreamFormatSettings } from '../features/playback/StreamFormatSettings'
import { PREVIEW_SOURCES, usePlaybackPrefs } from '../features/playback/prefs'
import { MyPremiumSettings } from '../features/playback/MyPremium'
import { RegisterLink } from '../features/users/RegisterLink'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { LANGUAGES, Language, setLanguage } from '../i18n'

// La etiqueta de cada sección es la clave `settings:sections.<id>`
const SECTIONS = [
  { id: 'connection', icon: Server },
  { id: 'appearance', icon: Palette },
  { id: 'playback', icon: Music4 },
  { id: 'youtube', icon: Plug },
  { id: 'scrobbling', icon: Sparkles },
  { id: 'subsonic', icon: Link2 },
  { id: 'app', icon: AppWindow },
  { id: 'connect', icon: MonitorSpeaker, feature: 'connect' },
  { id: 'passkeys', icon: KeyRound, feature: 'passkeys' },
  { id: 'feeds', icon: Rss, feature: 'feeds' },
  { id: 'server', icon: HardDrive, admin: true },
  { id: 'notifications', icon: Bell, admin: true },
] as const

function Card({ id, title, description, children, icon: Icon }: { id: string; title: string; description?: ReactNode; children: ReactNode; icon: typeof Server }) {
  return (
    <section id={`settings-${id}`} aria-labelledby={`h-${id}`} className="card p-5 sm:p-6 scroll-mt-24 min-w-0">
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
  const { t } = useTranslation('settings')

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
    toast(t('connection.saved'), 'success')
  }

  return (
    <Card id="connection" title={t('sections.connection')} icon={Server} description={t('connection.description')}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="s-url" className="label">{t('connection.url')}</label>
          <input id="s-url" className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t('connection.urlPlaceholder')} required />
          {isMixedContent(url) && <p className="hint text-warning">{t('connection.mixedContent')}</p>}
          <div className="mt-2"><LanSearch current={url} onPick={(u) => { setUrl(u); setResult(null) }} /></div>
        </div>
        <div>
          <label htmlFor="s-token" className="label">{t('connection.token')}</label>
          <div className="flex gap-2">
            <input id="s-token" className="input font-mono" type={showToken ? 'text' : 'password'} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" placeholder={t('connection.tokenPlaceholder')} />
            <button type="button" className="icon-btn" onClick={() => setShowToken(!showToken)} aria-label={showToken ? t('connection.hideToken') : t('connection.showToken')} aria-pressed={showToken}>{showToken ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}</button>
          </div>
        </div>
        {result && <p role="status" className={`text-sm ${result.ok ? 'text-success' : 'text-danger'}`}>{result.message}</p>}
        <PasskeyLogin url={url} onToken={setToken} />
        <RegisterLink url={url} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={test} disabled={testing}>{testing && <Spinner className="size-4" />} {t('connection.test')}</button>
          <button type="submit" className="btn btn-primary">{t('save')}</button>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-sm">
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">{t('connection.app')}</dt><dd className="font-semibold">v{__APP_VERSION__}</dd></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">{t('connection.server')}</dt><dd className="font-semibold">{app.health ? `v${app.health.version}` : '—'}</dd></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">yt-dlp</dt><YtdlpVersion /></div>
          <div className="rounded-xl bg-surface2/70 p-3"><dt className="text-xs text-muted">{t('connection.user')}</dt><dd className="font-semibold truncate">{app.me?.name ?? '—'}{app.me?.is_admin ? ` ${t('connection.adminSuffix')}` : ''}</dd></div>
        </dl>
      </form>
    </Card>
  )
}

// ---------- Apariencia ----------
function AppearanceSection() {
  const theme = useTheme()
  const { t, i18n } = useTranslation('settings')
  const { t: skins } = useTranslation('skins')
  const sysLabel = window.matchMedia('(prefers-color-scheme: dark)').matches ? t('appearance.darkLower') : t('appearance.lightLower')
  const schemes: Array<{ id: ColorScheme; label: string; icon: typeof Laptop }> = [
    { id: 'system', label: t('appearance.system', { current: sysLabel }), icon: Laptop },
    { id: 'light', label: t('appearance.light'), icon: Palette },
    { id: 'dark', label: t('appearance.dark'), icon: Palette },
  ]
  const changeLanguage = (lng: Language) => {
    setLanguage(lng).catch(() => toast(t('appearance.languageFailed'), 'error'))
  }
  return (
    <Card id="appearance" title={t('sections.appearance')} icon={Palette} description={t('appearance.description')}>
      <fieldset className="mb-5">
        <legend className="label inline-flex items-center gap-1.5"><Languages className="size-4" aria-hidden /> {t('appearance.language')}</legend>
        <p className="text-xs text-muted -mt-1 mb-2">{t('appearance.languageHint')}</p>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => (
            <label key={l.code} lang={l.intl} className="chip cursor-pointer has-[:checked]:bg-fg has-[:checked]:text-bg has-[:checked]:border-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <input type="radio" name="language" className="sr-only" checked={i18n.language === l.code} onChange={() => changeLanguage(l.code)} />
              {l.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">{t('appearance.mode')}</legend>
        <div className="flex flex-wrap gap-2">
          {schemes.map((s) => (
            <label key={s.id} className="chip cursor-pointer has-[:checked]:bg-fg has-[:checked]:text-bg has-[:checked]:border-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <input type="radio" name="scheme" className="sr-only" checked={theme.scheme === s.id} onChange={() => theme.setScheme(s.id)} />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">{t('appearance.colorTheme')}</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {THEMES.map((th) => (
            <label key={th.id} className={`relative flex items-center gap-3 rounded-2xl border p-3 cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${theme.theme === th.id && !theme.dynamic ? 'border-accent bg-accent/10' : 'border-line/60 hover:bg-surface2'}`}>
              <input type="radio" name="theme" className="sr-only" checked={theme.theme === th.id && !theme.dynamic} onChange={() => { theme.setTheme(th.id); theme.setDynamic(false) }} />
              <span className="size-8 rounded-full shrink-0 shadow-soft" style={{ background: th.swatch }} aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(`themes.${th.id}`)}</span>
                {(th.id === 'amoled' || th.id === 'contrast') && <span className="block text-[11px] text-muted leading-tight">{t(`themeDescriptions.${th.id}`)}</span>}
              </span>
              {theme.theme === th.id && !theme.dynamic && <CheckCircle2 className="absolute top-2 right-2 size-4 text-accent" aria-hidden />}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">{skins('title')}</legend>
        <p className="text-xs text-muted -mt-1 mb-2">{skins('hint')}</p>
        <SkinPicker />
      </fieldset>
      <div className="mt-4 divide-y divide-line/50">
        <Switch checked={theme.dynamic} onChange={theme.setDynamic} label={t('appearance.dynamic')} description={t('appearance.dynamicHint')} />
        <Switch checked={theme.effects} onChange={theme.setEffects} label={t('appearance.effects')} description={t('appearance.effectsHint')} />
        <Switch checked={theme.visualizer} onChange={theme.setVisualizer} label={t('appearance.visualizer')} description={t('appearance.visualizerHint')} />
      </div>
    </Card>
  )
}

// ---------- Reproducción ----------
function PlaybackSection() {
  const [s, update] = useAudioSettings()
  const { t } = useTranslation('settings')
  return (
    <Card id="playback" title={t('sections.playback')} icon={Music4} description={t('playback.description')}>
      <div className="divide-y divide-line/50">
        <Switch
          checked={s.processing}
          onChange={(v) => { update({ processing: v }); if (!v) toast(t('playback.processingReload'), 'info') }}
          label={t('playback.processing')}
          description={`${t('playback.processingHint')}${isIOS() ? ` ${t('playback.processingIos')}` : ''}`}
        />
        <Switch checked={s.normalize} onChange={(v) => update({ normalize: v })} label={t('playback.normalize')} description={t('playback.normalizeHint')} />
        <div className="py-3">
          <label htmlFor="xfade" className="block text-sm font-medium">{t('playback.crossfade')} <span className="text-accent">{s.crossfade ? t('playback.seconds', { count: s.crossfade }) : t('playback.offLower')}</span></label>
          <p className="text-xs text-muted mt-0.5 mb-2">{t('playback.crossfadeHint')}</p>
          <Slider id="xfade" min={0} max={12} step={1} value={s.crossfade} onChange={(v) => update({ crossfade: v })} label={t('playback.crossfadeSeconds')} valueText={s.crossfade ? t('playback.secondsLong', { count: s.crossfade }) : t('playback.off')} accent className="max-w-sm" />
        </div>
        <Switch checked={s.gapless} onChange={(v) => update({ gapless: v })} label={t('playback.gapless')} description={t('playback.gaplessHint')} />
        <Switch checked={s.sponsorBlock} onChange={(v) => update({ sponsorBlock: v })} label={t('playback.sponsorBlock')} description={t('playback.sponsorBlockHint')} />
        <Switch checked={s.syncServer} onChange={(v) => update({ syncServer: v })} label={t('playback.sync')} description={t('playback.syncHint')} />
      </div>
      <MyPremiumSettings />
      <PreviewSourcesSettings />
      <div className="mt-4 pt-4 border-t border-line/50">
        <h3 className="font-semibold mb-1">{t('playback.equalizer')}</h3>
        <EqualizerPanel />
      </div>
    </Card>
  )
}

/** De dónde salen las muestras de canciones (pulsación larga o «Escuchar muestra»). */
function PreviewSourcesSettings() {
  const [prefs, update] = usePlaybackPrefs()
  const { t } = useTranslation('settings')
  const on = prefs.previewSources
  const toggle = (src: (typeof PREVIEW_SOURCES)[number], v: boolean) =>
    update({ previewSources: PREVIEW_SOURCES.filter((x) => (x === src ? v : on.includes(x))) })
  return (
    <div className="mt-4 pt-4 border-t border-line/50">
      <h3 className="font-semibold">{t('playback.previews')}</h3>
      <p className="text-xs text-muted mt-0.5">{t('playback.previewsHint')}</p>
      <div className="divide-y divide-line/50">
        {PREVIEW_SOURCES.map((src) => (
          <Switch
            key={src}
            checked={on.includes(src)}
            // Al menos una: sin fuentes no habría muestras
            disabled={on.length === 1 && on.includes(src)}
            onChange={(v) => toggle(src, v)}
            label={t(`playback.previewSource.${src}`)}
            description={t(`playback.previewSource.${src}Hint`)}
          />
        ))}
      </div>
    </div>
  )
}

// ---------- YouTube Music ----------
function YouTubeSection() {
  const app = useApp()
  const [confirm, setConfirm] = useState(false)
  const { t } = useTranslation('settings')
  const s = app.authStatus
  return (
    <Card id="youtube" title={t('sections.youtube')} icon={Plug} description={t('youtube.description')}>
      <p className="text-sm">
        {t('youtube.status')} <strong className={s?.authenticated ? 'text-success' : s?.expired ? 'text-warning' : 'text-muted'}>{s?.authenticated ? t('youtube.connected') : s?.expired ? t('youtube.expired') : t('youtube.disconnected')}</strong>
        {s?.last_check && <span className="text-muted"> · {t('youtube.checked', { when: timeAgo(s.last_check) })}</span>}
      </p>
      <div className="flex flex-wrap gap-2 mt-4">
        <button type="button" className="btn btn-primary" onClick={app.requestLogin}><LogIn className="size-4" aria-hidden /> {s?.authenticated ? t('youtube.updateCookies') : t('youtube.connect')}</button>
        <button type="button" className="btn btn-secondary" onClick={async () => { const r = await app.checkCookies(); toast(r?.authenticated ? t('youtube.cookiesValid') : t('youtube.cookiesInvalid'), r?.authenticated ? 'success' : 'error') }}><RefreshCw className="size-4" aria-hidden /> {t('youtube.checkNow')}</button>
        {s?.authenticated && <button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}><Unplug className="size-4" aria-hidden /> {t('youtube.disconnect')}</button>}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger title={t('youtube.disconnectConfirm')} confirmLabel={t('youtube.disconnect')} onConfirm={async () => {
        await app.logoutYt()
        toast(t('youtube.disconnectedToast'), 'info')
      }}>
        {t('youtube.disconnectBody')}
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
  const { t } = useTranslation('settings')

  useEffect(() => {
    getScrobbling().then(setData).catch((e) => setError(getErrorMessage(e)))
  }, [])

  const save = async (changes: Parameters<typeof saveScrobbling>[0]) => {
    setBusy(true)
    try {
      setData(await saveScrobbling(changes))
      toast(t('scrobbling.updated'), 'success')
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
      toast(getErrorMessage(e, t('scrobbling.lastfmFailed')), 'error')
    }
  }

  return (
    <Card id="scrobbling" title={t('sections.scrobbling')} icon={Sparkles} description={t('scrobbling.description')}>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!data && !error && <Spinner />}
      {data && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-line/60 p-4">
            <h3 className="font-semibold">ListenBrainz</h3>
            <p className="text-xs text-muted mt-0.5">{data.listenbrainz.configured ? t('scrobbling.lbConfigured') : t('scrobbling.lbGetToken')}</p>
            <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); save({ listenbrainz_token: lbToken, listenbrainz_enabled: true }); setLbToken('') }}>
              <label htmlFor="lb-token" className="sr-only">{t('scrobbling.lbToken')}</label>
              <input id="lb-token" className="input font-mono text-xs" type="password" value={lbToken} onChange={(e) => setLbToken(e.target.value)} placeholder={data.listenbrainz.configured ? t('savedPlaceholder') : t('scrobbling.userToken')} autoComplete="off" />
              <button type="submit" className="btn btn-secondary shrink-0" disabled={busy || !lbToken}>{t('save')}</button>
            </form>
            {data.listenbrainz.configured && <Switch checked={data.listenbrainz.enabled} onChange={(v) => save({ listenbrainz_enabled: v })} label={t('scrobbling.sendLb')} />}
          </div>
          <div className="rounded-2xl border border-line/60 p-4">
            <h3 className="font-semibold">Last.fm</h3>
            {!data.lastfm.available ? (
              <p className="text-xs text-muted mt-1">{t('scrobbling.lastfmUnavailableBefore')} <code>LASTFM_API_KEY</code> {t('scrobbling.and')} <code>LASTFM_API_SECRET</code> {t('scrobbling.lastfmUnavailableAfter')}</p>
            ) : data.lastfm.configured ? (
              <>
                <p className="text-xs text-muted mt-0.5">{t('scrobbling.connectedAs')} <strong className="text-fg">{data.lastfm.username}</strong>.</p>
                <Switch checked={data.lastfm.enabled} onChange={(v) => save({ lastfm_enabled: v })} label={t('scrobbling.sendLastfm')} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await disconnectLastfm(); setData(await getScrobbling()) }}>{t('scrobbling.disconnect')}</button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted mt-0.5">{t('scrobbling.lastfmRedirect')}</p>
                <button type="button" className="btn btn-primary mt-3" onClick={connectLastfm}>{t('scrobbling.connectLastfm')}</button>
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
  const { t } = useTranslation('settings')

  useEffect(() => {
    getSubsonicInfo().then(setInfo).catch((e) => setError(getErrorMessage(e, t('subsonic.unavailable'))))
  }, [app.backendUrl, t])

  const serverUrl = info?.server_url_hint || app.backendUrl
  const Row = ({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) => (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-2">
        <input readOnly className="input font-mono text-xs" type={secret && !show ? 'password' : 'text'} value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        {secret && <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? t('subsonic.hidePassword') : t('subsonic.showPassword')} aria-pressed={show}>{show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}</button>}
        <button type="button" className="icon-btn" onClick={async () => toast((await copyText(value)) ? t('subsonic.copied', { label }) : t('copyFailed'))} aria-label={t('subsonic.copyLabel', { label })}><Copy className="size-5" aria-hidden /></button>
      </div>
    </div>
  )

  return (
    <Card id="subsonic" title={t('subsonic.title')} icon={Link2} description={t('subsonic.description')}>
      {error && <p className="text-sm text-muted">{error}</p>}
      {info && (
        <div className="space-y-3">
          <Row label={t('subsonic.server')} value={serverUrl} />
          <Row label={t('subsonic.user')} value={info.username} />
          {info.password ? <Row label={t('subsonic.password')} value={info.password} secret /> : <p className="text-sm text-muted">{info.uses_token_as_password ? t('subsonic.useToken') : t('subsonic.generateHint')}</p>}
          <p className="hint">{t('subsonic.passwordHint')}</p>
          <button type="button" className="btn btn-secondary" onClick={() => (info.password ? setConfirm(true) : regenerateSubsonicPassword().then((p) => setInfo({ ...info, password: p })))}><RefreshCw className="size-4" aria-hidden /> {info.password ? t('subsonic.regenerate') : t('subsonic.generate')}</button>
        </div>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={t('subsonic.regenerateConfirm')} confirmLabel={t('subsonic.regenerateShort')} onConfirm={async () => {
        const p = await regenerateSubsonicPassword()
        setInfo((i) => i && { ...i, password: p })
        setShow(true)
        toast(t('subsonic.regenerated'), 'success')
      }}>
        {t('subsonic.regenerateBody')}
      </ConfirmDialog>
    </Card>
  )
}

// ---------- App (PWA) ----------
function AppSection() {
  const { canInstall, standalone, install, platform } = usePwaInstall()
  const { t } = useTranslation('settings')
  const tu = useTranslation('update').t
  return (
    <Card id="app" title={t('sections.app')} icon={AppWindow} description={t('app.description')}>
      {isNativeApp() ? (
        <div className="space-y-2">
          <button type="button" className="btn btn-secondary" onClick={requestUpdateCheck}>
            <RefreshCw className="size-4" aria-hidden /> {tu('check')}
          </button>
          <p className="hint">{tu('sectionHint')}</p>
        </div>
      ) : standalone ? (
        <p className="text-sm text-success inline-flex items-center gap-2"><CheckCircle2 className="size-4" aria-hidden /> {t('app.installed')}</p>
      ) : canInstall ? (
        <button type="button" className="btn btn-primary" onClick={async () => { const r = await install(); toast(r === 'accepted' ? t('app.installedToast') : t('app.installCancelled'), r === 'accepted' ? 'success' : 'info') }}>
          <Smartphone className="size-4" aria-hidden /> {t('app.install')}
        </button>
      ) : (
        <div className="text-sm text-muted space-y-1">
          {platform === 'ios' && <p>{t('app.iosBefore')} <strong>{t('app.iosShare')}</strong> → <strong>{t('app.iosAdd')}</strong> {t('app.iosAfter')}</p>}
          {platform === 'safari-mac' && <p>{t('app.macBefore')} <strong>{t('app.macFile')}</strong> → <strong>{t('app.macDock')}</strong>.</p>}
          {platform === 'firefox-desktop' && <p>{t('app.firefox')}</p>}
          {platform === 'other' && <p>{t('app.other')}</p>}
        </div>
      )}
      <p className="text-xs text-muted mt-4">{t('app.offlineBefore')} <TLink to="/offline" className="text-accent underline">{t('app.offlineLink')}</TLink>.</p>
    </Card>
  )
}

// ---------- Servidor (admin) ----------
function ServerSection() {
  const [server, setServer] = useState<ServerSettings | null>(null)
  const [stats, setStats] = useState<CacheStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const { t } = useTranslation('settings')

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
    <Card id="server" title={t('sections.server')} icon={HardDrive} description={t('server.description')}>
      {server && (
        <div className="divide-y divide-line/50">
          {server.stream_format !== undefined && <StreamFormatSettings server={server} save={saveServer} />}
          <Switch checked={server.sponsorblock_downloads} onChange={(v) => saveServer({ sponsorblock_downloads: v })} label={t('server.sponsorBlock')} description={t('server.sponsorBlockHint')} />
          {server.download_format !== undefined && (
            <div className="py-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="srv-format" className="label">{t('server.downloadFormat')}</label>
                  <select id="srv-format" className="input" value={server.download_format} onChange={(e) => saveServer({ download_format: e.target.value as DownloadFormat })}>
                    {(Object.keys(DOWNLOAD_BITRATES) as DownloadFormat[]).map((f) => <option key={f} value={f}>{t(`server.formats.${f}`)}</option>)}
                  </select>
                </div>
                {DOWNLOAD_BITRATES[server.download_format].length > 0 && (
                  <div>
                    <label htmlFor="srv-bitrate" className="label">{t('server.bitrate')}</label>
                    <select id="srv-bitrate" className="input" value={server.download_bitrate ?? ''} onChange={(e) => saveServer({ download_format: server.download_format, download_bitrate: Number(e.target.value) })}>
                      {DOWNLOAD_BITRATES[server.download_format].map((b) => <option key={b} value={b}>{t('server.kbps', { value: b })}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <p className="hint">{t(`server.formatHints.${server.download_format}`)}</p>
              {server.download_video_height !== undefined && (
                <div>
                  <label htmlFor="srv-video" className="label">{t('server.videoHeight')}</label>
                  <select id="srv-video" className="input max-w-40" value={server.download_video_height} onChange={(e) => saveServer({ download_video_height: Number(e.target.value) })}>
                    {[480, 720, 1080].map((h) => <option key={h} value={h}>{h}p</option>)}
                  </select>
                  <p className="hint">{t('server.videoHeightHint')}</p>
                </div>
              )}
              <div>
                <label htmlFor="srv-parallel" className="label">{t('server.parallel')}</label>
                <select id="srv-parallel" className="input max-w-32" value={server.parallel_downloads ?? 1} onChange={(e) => saveServer({ parallel_downloads: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <p className="hint">{t('server.parallelHint')}</p>
              </div>
            </div>
          )}
          <div className="py-3">
            <label htmlFor="srv-country" className="label">{t('server.country')}</label>
            <input id="srv-country" className="input max-w-32 uppercase" maxLength={2} defaultValue={server.default_country} onBlur={(e) => e.target.value && e.target.value !== server.default_country && saveServer({ default_country: e.target.value.toUpperCase() })} />
          </div>
        </div>
      )}
      <RecognizeKeySettings />
      {stats && (
        <div className="mt-4 pt-4 border-t border-line/50">
          <h3 className="font-semibold">{t('server.cache')}</h3>
          <p className="text-sm text-muted mt-0.5">{t('server.files', { count: stats.file_count })} · {stats.total_size_formatted}</p>
          <div className="divide-y divide-line/50">
            <Switch checked={stats.settings.enabled} onChange={(v) => saveCache({ enabled: v })} label={t('server.cacheEnabled')} />
            <div className="py-3 grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="c-days" className="label">{t('server.retention')}</label>
                <input id="c-days" type="number" min={1} max={365} className="input" defaultValue={stats.settings.retention_days} onBlur={(e) => saveCache({ retention_days: Number(e.target.value) })} />
              </div>
              <div>
                <label htmlFor="c-size" className="label">{t('server.maxSize')}</label>
                <input id="c-size" type="number" min={0} className="input" defaultValue={stats.settings.max_size_mb ?? 2048} onBlur={(e) => saveCache({ max_size_mb: Number(e.target.value) })} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={async () => { setBusy(true); try { const r = await cleanupCache(); toast(t('server.cleaned', { count: r.deleted, freed: r.freed_formatted }), 'success') } finally { setBusy(false); reloadStats() } }}>{t('server.cleanExpired')}</button>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)}>{t('server.clearCache')}</button>
          </div>
        </div>
      )}
      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} danger title={t('server.clearConfirm')} confirmLabel={t('server.clear')} onConfirm={async () => {
        const r = await clearCache()
        toast(t('server.cleared', { freed: r.freed_formatted }), 'success')
        reloadStats()
      }}>
        {t('server.clearBody')}
      </ConfirmDialog>
    </Card>
  )
}

/** Clave de AcoustID para «Reconocer canción» (antes solo con la variable de entorno). */
function RecognizeKeySettings() {
  const { t } = useTranslation('settings')
  const app = useApp()
  const [state, setState] = useState<RecognizeSettings | null>(null)
  const [unsupported, setUnsupported] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getRecognizeSettings().then(setState).catch(() => setUnsupported(true))
  }, [])

  const save = async (value: string) => {
    setBusy(true)
    try {
      const r = await saveRecognizeKey(value)
      setState(r)
      setKey('')
      app.refreshBackend()
      toast(value ? (r.available ? t('server.recognize.saved') : t('server.recognize.savedNoChromaprint')) : t('server.recognize.removed'), value && !r.available ? 'error' : 'success')
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 pt-4 border-t border-line/50">
      <h3 className="font-semibold">{t('server.recognize.title')}</h3>
      <p className="text-sm text-muted mt-0.5">
        {t('server.recognize.description')}{' '}
        <a href="https://acoustid.org/new-application" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">{t('server.recognize.getKey')}</a>
      </p>
      {unsupported ? (
        <p className="text-sm text-warning mt-2">{t('server.recognize.unsupported')}</p>
      ) : state && (
        <>
          <p className={`text-sm mt-2 ${state.available ? 'text-success' : 'text-muted'}`}>
            {state.available ? t('server.recognize.active', { hint: state.key_hint ?? '' }) : state.configured ? t('server.recognize.noChromaprint') : t('server.recognize.inactive')}
          </p>
          {state.from_env ? (
            <p className="text-xs text-subtle mt-1">{t('server.recognize.fromEnv')}</p>
          ) : (
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (key.trim()) save(key.trim()) }}>
              <label htmlFor="srv-acoustid" className="sr-only">{t('server.recognize.label')}</label>
              <input
                id="srv-acoustid"
                className="input font-mono min-w-0 flex-1 basis-48"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={state.configured ? t('server.recognize.replacePlaceholder') : t('server.recognize.placeholder')}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                maxLength={64}
              />
              <button type="submit" className="btn btn-primary" disabled={busy || !key.trim()}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('server.recognize.save')}</button>
              {state.configured && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => save('')}>{t('server.recognize.remove')}</button>}
            </form>
          )}
        </>
      )}
    </div>
  )
}

// ---------- Notificaciones (admin) ----------
function NotificationsSection() {
  const [n, setN] = useState<NotificationSettings | null>(null)
  const [botToken, setBotToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { t } = useTranslation('settings')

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
      toast(t('notifications.saved'), 'success')
    } catch (err) {
      toast(getErrorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card id="notifications" title={t('sections.notifications')} icon={Bell} description={t('notifications.description')}>
      {error && <p className="text-sm text-danger">{error}</p>}
      {n && (
        <form onSubmit={save} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="n-url" className="label">{t('notifications.ntfyServer')}</label><input id="n-url" className="input" value={n.ntfy_url} onChange={(e) => setN({ ...n, ntfy_url: e.target.value })} placeholder="https://ntfy.sh" /></div>
            <div><label htmlFor="n-topic" className="label">{t('notifications.ntfyTopic')}</label><input id="n-topic" className="input" value={n.ntfy_topic} onChange={(e) => setN({ ...n, ntfy_topic: e.target.value })} placeholder={t('notifications.topicPlaceholder')} /></div>
            <div><label htmlFor="n-bot" className="label">{t('notifications.botToken')}</label><input id="n-bot" className="input font-mono text-xs" type="password" value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder={n.telegram_configured ? t('savedPlaceholder') : '123456:ABC…'} autoComplete="off" /></div>
            <div><label htmlFor="n-chat" className="label">{t('notifications.chatId')}</label><input id="n-chat" className="input" value={n.telegram_chat_id} onChange={(e) => setN({ ...n, telegram_chat_id: e.target.value })} /></div>
          </div>
          <div className="divide-y divide-line/50">
            <Switch checked={n.on_job_finished} onChange={(v) => setN({ ...n, on_job_finished: v })} label={t('notifications.onJob')} />
            <Switch checked={n.on_cookies_expired} onChange={(v) => setN({ ...n, on_cookies_expired: v })} label={t('notifications.onCookies')} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('save')}</button>
            <button type="button" className="btn btn-secondary" onClick={async () => { try { const r = await testNotifications(); toast(r.message, r.success ? 'success' : 'error') } catch (e) { toast(getErrorMessage(e), 'error') } }}>{t('notifications.test')}</button>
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
  const { t } = useTranslation('settings')
  useDocumentTitle(t('title'))

  useEffect(() => {
    if (section) document.getElementById(`settings-${section}`)?.scrollIntoView({ block: 'start' })
  }, [section])

  const visible = SECTIONS.filter((s) => (!('admin' in s && s.admin) || app.isAdmin) && (!('feature' in s) || app.hasFeature(s.feature)))

  return (
    <div>
      <PageTitle>{t('title')}</PageTitle>
      <nav aria-label={t('sectionsNav')} className="flex gap-2 overflow-x-auto no-scrollbar pb-4 mb-2 -mx-1 px-1 sticky top-[var(--header-h)] z-10">
        {visible.map((s) => (
          <a key={s.id} href={`#settings-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`settings-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="chip glass">
            <s.icon className="size-4" aria-hidden /> {t(`sections.${s.id}`)}
          </a>
        ))}
      </nav>
      <div className="grid grid-cols-1 gap-6 max-w-4xl">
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
