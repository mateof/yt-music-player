import { ReactNode, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import {
  AlarmClock, ArrowLeft, AudioWaveform, BookmarkPlus, CalendarClock, Cloud, Compass, Download, FileInput, FolderDown, Gauge, History, Home, Library, Menu as MenuIcon,
  Moon, Palette, PartyPopper, Podcast, Search, Settings, ShieldAlert, Shuffle, Sparkles, Sun, TriangleAlert, Users, WifiOff, X,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useJobs } from '../../context/JobsContext'
import { usePlayer } from '../../player/PlayerContext'
import { THEMES, useTheme } from '../../theme/theme'
import { Feature, isMixedContent, timeAgo } from '../../services/api'
import { TLink, useBack, useBackHandler, useRouteEnterAnimation, useScrollRestoration, useSystemBack } from '../../ui/navigation'
import { Menu, MenuItem, MenuSeparator } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { usePwaInstall } from '../../pwa/install'
import { SearchBox } from './SearchBox'
import { AccountMenu } from '../AccountMenu'
import { currentCover } from '../player/PlayerBar'

type NavLabel = 'nav.home' | 'nav.search' | 'nav.explore' | 'nav.library' | 'nav.podcasts' | 'nav.recent' | 'nav.later' | 'nav.mixes' | 'nav.wrapped' | 'nav.party' | 'nav.import' | 'nav.recognize' | 'nav.alarm' | 'nav.local' | 'nav.offline' | 'nav.downloads' | 'nav.schedules' | 'nav.users' | 'nav.status' | 'nav.settings'

interface NavItem {
  to: string
  label: NavLabel
  icon: typeof Home
  match: (p: string) => boolean
  auth?: boolean
  admin?: boolean
  /** Solo si el servidor anuncia esta función en /api/health */
  feature?: Feature
}

const PRIMARY: NavItem[] = [
  { to: '/', label: 'nav.home', icon: Home, match: (p) => p === '/' },
  { to: '/search', label: 'nav.search', icon: Search, match: (p) => p.startsWith('/search') },
  { to: '/explore', label: 'nav.explore', icon: Compass, match: (p) => p.startsWith('/explore') || p.startsWith('/mood') },
  { to: '/library', label: 'nav.library', icon: Library, match: (p) => p.startsWith('/library'), auth: true },
  { to: '/podcasts', label: 'nav.podcasts', icon: Podcast, match: (p) => p.startsWith('/podcasts') || p.startsWith('/podcast/') || p.startsWith('/channel'), auth: true },
]

const SECONDARY: NavItem[] = [
  { to: '/recent', label: 'nav.recent', icon: History, match: (p) => p.startsWith('/recent') },
  { to: '/later', label: 'nav.later', icon: BookmarkPlus, match: (p) => p.startsWith('/later') },
  { to: '/mixes', label: 'nav.mixes', icon: Shuffle, match: (p) => p.startsWith('/mixes'), feature: 'stats' },
  { to: '/wrapped', label: 'nav.wrapped', icon: Sparkles, match: (p) => p.startsWith('/wrapped'), feature: 'stats' },
  { to: '/party', label: 'nav.party', icon: PartyPopper, match: (p) => p.startsWith('/party'), feature: 'party' },
  { to: '/import', label: 'nav.import', icon: FileInput, match: (p) => p.startsWith('/import'), feature: 'import' },
  { to: '/recognize', label: 'nav.recognize', icon: AudioWaveform, match: (p) => p.startsWith('/recognize') },
  { to: '/alarm', label: 'nav.alarm', icon: AlarmClock, match: (p) => p.startsWith('/alarm') },
  { to: '/local', label: 'nav.local', icon: FolderDown, match: (p) => p.startsWith('/local') },
  { to: '/offline', label: 'nav.offline', icon: WifiOff, match: (p) => p.startsWith('/offline') },
  { to: '/downloads', label: 'nav.downloads', icon: Cloud, match: (p) => p.startsWith('/downloads') },
  { to: '/schedules', label: 'nav.schedules', icon: CalendarClock, match: (p) => p.startsWith('/schedules'), admin: true },
  { to: '/users', label: 'nav.users', icon: Users, match: (p) => p.startsWith('/users'), admin: true },
  { to: '/status', label: 'nav.status', icon: Gauge, match: (p) => p.startsWith('/status'), admin: true, feature: 'status' },
  { to: '/settings', label: 'nav.settings', icon: Settings, match: (p) => p.startsWith('/settings') },
]

function NavLinkItem({ item, compact = false }: { item: NavItem; compact?: boolean }) {
  const { t } = useTranslation('shell')
  const { pathname } = useLocation()
  const app = useApp()
  const jobs = useJobs()
  const active = item.match(pathname)
  const needsLogin = item.auth && !app.isAuthenticated && !app.checkingAuth
  const badge = item.to === '/downloads' && jobs.activeCount > 0 ? jobs.activeCount : null
  return (
    <TLink
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={(e) => {
        if (needsLogin) {
          e.preventDefault()
          app.requestLogin()
        }
      }}
      className={`group flex items-center gap-3 rounded-xl px-3 ${compact ? 'py-2' : 'py-2.5'} text-sm font-semibold transition-colors ${active ? 'bg-accent/12 text-fg' : 'text-muted hover:text-fg hover:bg-surface2/70'}`}
    >
      <item.icon className={`size-5 shrink-0 ${active ? 'text-accent' : ''}`} aria-hidden />
      <span className="truncate flex-1">{t(item.label)}</span>
      {badge && <span className="badge bg-accent text-on-accent">{badge}</span>}
    </TLink>
  )
}

function Sidebar() {
  const { t } = useTranslation('shell')
  const app = useApp()
  return (
    <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[var(--sidebar-w)] flex-col gap-2 p-3 pb-[calc(var(--player-h)+1.5rem)] border-r border-line/50 bg-surface/40">
      <TLink to="/" className="flex items-center gap-2.5 px-3 h-12 mb-2 rounded-xl" aria-label={t('brandHome')}>
        <span className="grid place-items-center size-9 rounded-xl text-white shadow-glow" style={{ background: 'var(--brand-gradient)' }} aria-hidden>
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M9 7.5v9l7-4.5-7-4.5z" /></svg>
        </span>
        <span className="font-display text-lg font-extrabold tracking-tight">YT Music <span className="text-gradient">Player</span></span>
      </TLink>
      <nav aria-label={t('nav.primary')} className="space-y-0.5">
        {PRIMARY.map((i) => <NavLinkItem key={i.to} item={i} />)}
      </nav>
      <div className="h-px bg-line/50 my-2 mx-3" />
      <nav aria-label={t('nav.more')} className="space-y-0.5 overflow-y-auto no-scrollbar">
        {SECONDARY.filter((i) => (!i.admin || app.isAdmin) && (!i.feature || app.hasFeature(i.feature))).map((i) => <NavLinkItem key={i.to} item={i} compact />)}
      </nav>
    </aside>
  )
}

function MobileTabBar() {
  const { t } = useTranslation(['shell', 'common'])
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const app = useApp()
  useEffect(() => setMoreOpen(false), [pathname])
  const closeMore = useCallback(() => setMoreOpen(false), [])
  useBackHandler(moreOpen, closeMore)
  const items = PRIMARY.slice(0, 4)
  const moreActive = !items.some((i) => i.match(pathname))
  return (
    <>
      <nav aria-label={t('nav.primary')} className="md:hidden fixed bottom-0 inset-x-0 z-40 glass-strong border-t border-line/60 pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-5 h-[var(--tabbar-h)]">
          {items.map((item) => {
            const active = item.match(pathname)
            return (
              <li key={item.to}>
                <TLink
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  onClick={(e) => { if (item.auth && !app.isAuthenticated && !app.checkingAuth) { e.preventDefault(); app.requestLogin() } }}
                  className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? 'text-fg' : 'text-subtle'}`}
                >
                  <span className={`grid place-items-center h-7 w-12 rounded-full transition-colors ${active ? 'bg-accent/15 text-accent' : ''}`}><item.icon className="size-5" aria-hidden /></span>
                  {t(item.label)}
                </TLink>
              </li>
            )
          })}
          <li>
            <button type="button" onClick={() => setMoreOpen(true)} aria-expanded={moreOpen} className={`flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold ${moreActive ? 'text-fg' : 'text-subtle'}`}>
              <span className={`grid place-items-center h-7 w-12 rounded-full ${moreActive ? 'bg-accent/15 text-accent' : ''}`}><MenuIcon className="size-5" aria-hidden /></span>
              {t('nav.moreShort')}
            </button>
          </li>
        </ul>
      </nav>
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50" role="presentation">
          <button type="button" className="absolute inset-0 bg-[var(--c-scrim)]" aria-label={t('nav.closeMenu')} onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-elevated border-t border-line/60 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lift" role="dialog" aria-label={t('nav.moreSections')}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-bold">{t('nav.moreShort')}</h2>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMoreOpen(false)} aria-label={t('common:actions.close')}><X className="size-5" aria-hidden /></button>
            </div>
            <nav aria-label={t('nav.moreSections')} className="grid gap-0.5">
              {[PRIMARY[4], ...SECONDARY].filter((i) => (!i.admin || app.isAdmin) && (!i.feature || app.hasFeature(i.feature))).map((i) => <NavLinkItem key={i.to} item={i} />)}
            </nav>
          </div>
        </div>
      )}
    </>
  )
}

function ThemeMenu() {
  const { t: tr } = useTranslation('shell')
  const t = useTheme()
  return (
    <Menu label={tr('theme.label')} trigger={<Palette className="size-5" aria-hidden />}>
      {(close) => (
        <div className="w-64">
          <button type="button" role="menuitem" className="menu-item" onClick={() => { t.toggleScheme() }}>
            {t.resolvedDark ? <Sun className="size-4 text-muted" aria-hidden /> : <Moon className="size-4 text-muted" aria-hidden />}
            <span className="flex-1">{t.resolvedDark ? tr('theme.toLight') : tr('theme.toDark')}</span>
            {t.scheme === 'system' && <span className="text-[10px] text-subtle">{tr('theme.system')}</span>}
          </button>
          <MenuSeparator />
          <p className="px-3 pt-1 pb-2 text-xs font-semibold text-muted">{tr('theme.color')}</p>
          <div className="grid grid-cols-4 gap-2 px-3 pb-2">
            {THEMES.map((th) => (
              <button
                key={th.id}
                type="button"
                role="menuitemradio"
                aria-checked={t.theme === th.id && !t.dynamic}
                title={th.name}
                aria-label={th.name}
                onClick={() => { t.setTheme(th.id); t.setDynamic(false) }}
                className={`size-11 rounded-full border-2 transition-[scale] hover:scale-105 ${t.theme === th.id && !t.dynamic ? 'border-fg' : 'border-transparent'}`}
                style={{ background: th.swatch }}
              />
            ))}
          </div>
          <MenuItem icon={<Palette />} checked={t.dynamic} onClick={() => { t.setDynamic(!t.dynamic) }}>{tr('theme.dynamic')}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Settings />} onClick={() => { close(); window.location.hash = '#/settings?section=appearance' }}>{tr('theme.more')}</MenuItem>
        </div>
      )}
    </Menu>
  )
}

function Header() {
  const { t } = useTranslation('shell')
  const { pathname } = useLocation()
  const { canInstall, install } = usePwaInstall()
  const jobs = useJobs()
  const [scrolled, setScrolled] = useState(false)

  // Fallback de la cabecera compacta donde no hay scroll-driven animations
  useEffect(() => {
    if (CSS.supports('(animation-timeline: scroll()) and (animation-range: 0% 100%)')) return
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  const back = useBack()

  return (
    <header className={`app-header sticky top-0 z-30 h-[var(--header-h)] pt-[env(safe-area-inset-top)] box-content ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="h-full flex items-center gap-2 px-4 sm:px-6">
        {back.visible && (
          <button type="button" className="icon-btn -ml-2 shrink-0" onClick={back.goBack} aria-label={t('back')} title={t('back')}>
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        )}
        <TLink to="/" className="md:hidden flex items-center gap-2 mr-1 min-w-0" aria-label={t('brandHome')}>
          <span className="grid place-items-center size-8 rounded-lg text-white shrink-0" style={{ background: 'var(--brand-gradient)' }} aria-hidden>
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor"><path d="M9 7.5v9l7-4.5-7-4.5z" /></svg>
          </span>
          <span className="font-display font-extrabold tracking-tight truncate">YT Music</span>
        </TLink>
        {/* En móvil la búsqueda está en su pestaña; en escritorio, siempre a mano */}
        <div className="hidden md:block flex-1 max-w-xl">
          {pathname !== '/search' && <SearchBox />}
        </div>
        <div className="flex items-center gap-0.5 ml-auto">
          {canInstall && (
            <button type="button" className="btn btn-secondary btn-sm max-sm:px-2.5" onClick={() => install()} aria-label={t('install')}>
              <Download className="size-4" aria-hidden /> <span className="hidden sm:inline">{t('install')}</span>
            </button>
          )}
          {jobs.activeCount > 0 && (
            <TLink to="/downloads" className="icon-btn relative" aria-label={t('activeDownloads', { count: jobs.activeCount })} title={t('activeDownloadsTitle')}>
              <Cloud className="size-5 animate-pulse" aria-hidden />
              <span className="absolute top-1 right-1 badge bg-accent text-on-accent px-1.5 py-0 text-[10px]">{jobs.activeCount}</span>
            </TLink>
          )}
          <ThemeMenu />
          <AccountMenu />
        </div>
      </div>
    </header>
  )
}

function Banners() {
  const { t } = useTranslation(['shell', 'common'])
  const app = useApp()
  const player = usePlayer()
  const offer = player.resumeOffer
  const [dismissedExpired, setDismissedExpired] = useState(false)
  // Servidor sin clave de administrador (modo abierto): un solo aviso, que se puede ocultar en la sesión
  const [dismissedOpen, setDismissedOpen] = useState(() => sessionStorage.getItem('yt-open-mode-dismissed') === '1')
  return (
    <div className="space-y-3 px-4 sm:px-6 empty:hidden">
      {app.me?.auth_mode === 'open' && !dismissedOpen && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <ShieldAlert className="size-5 text-warning shrink-0" aria-hidden />
          <p className="flex-1 min-w-48"><strong>{t('banners.openModeTitle')}</strong> {t('banners.openModeBody')}</p>
          <TLink to="/status?section=security" className="btn btn-primary btn-sm">{t('banners.openModeAction')}</TLink>
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => { sessionStorage.setItem('yt-open-mode-dismissed', '1'); setDismissedOpen(true) }} aria-label={t('banners.hide')}><X className="size-4" aria-hidden /></button>
        </div>
      )}
      {app.authStatus?.expired && !dismissedExpired && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <TriangleAlert className="size-5 text-warning shrink-0" aria-hidden />
          <p className="flex-1 min-w-48"><strong>{t('banners.expiredTitle')}</strong> {t('banners.expiredBody')}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={app.requestLogin}>{t('banners.reconnect')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const r = await app.checkCookies(); if (r?.authenticated) toast(t('banners.cookiesBack'), 'success') }}>{t('account.checkNow')}</button>
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => setDismissedExpired(true)} aria-label={t('banners.hide')}><X className="size-4" aria-hidden /></button>
        </div>
      )}
      {isMixedContent(app.backendUrl) && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <TriangleAlert className="size-5 text-warning shrink-0" aria-hidden />
          <p className="flex-1">{t('banners.mixed')}</p>
          <TLink to="/settings" className="btn btn-secondary btn-sm">{t('nav.settings')}</TLink>
        </div>
      )}
      {app.healthError && !isMixedContent(app.backendUrl) && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-3 text-sm">
          <TriangleAlert className="size-5 text-danger shrink-0" aria-hidden />
          <p className="flex-1">{t('banners.noServer')} <code className="text-xs">{app.backendUrl}</code></p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={app.refreshBackend}>{t('common:actions.retry')}</button>
          <TLink to="/settings" className="btn btn-ghost btn-sm">{t('banners.configure')}</TLink>
        </div>
      )}
      {offer && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-3 text-sm">
          <History className="size-5 text-accent shrink-0" aria-hidden />
          <p className="flex-1 min-w-48">
            <strong>{t('banners.resume')}</strong>: {offer.title} · {offer.subtitle}
            <span className="text-muted"> ({offer.device ? `${offer.device}, ` : ''}{timeAgo(offer.updatedAt)})</span>
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={offer.apply}>{t('banners.continue')}</button>
          <button type="button" className="icon-btn icon-btn-sm" onClick={offer.dismiss} aria-label={t('banners.dismiss')}><X className="size-4" aria-hidden /></button>
        </div>
      )}
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation('shell')
  const player = usePlayer()
  const theme = useTheme()
  const cover = currentCover(player)

  useEffect(() => {
    theme.setCoverForDynamic(cover)
  }, [cover, theme])

  // Arriba al entrar en una pantalla; donde estaba al volver atrás
  useScrollRestoration()
  useRouteEnterAnimation()
  // Botón Atrás del sistema en la app Android
  useSystemBack()

  return (
    <>
      <div className="ambient-bg" aria-hidden />
      <a href="#main" className="sr-only-focusable fixed top-2 left-2 z-[100] btn btn-primary">{t('skipToContent')}</a>
      <Sidebar />
      <div className="md:pl-[var(--sidebar-w)] min-h-dvh">
        <Header />
        <Banners />
        <main id="main" className="vt-main px-4 sm:px-6 pt-4 pb-[calc(var(--player-h)+var(--tabbar-h)+3rem+env(safe-area-inset-bottom))] md:pb-[calc(var(--player-h)+3rem)] max-w-[110rem]">
          {children}
        </main>
      </div>
      <MobileTabBar />
    </>
  )
}
