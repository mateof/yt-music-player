import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AudioLines, AudioWaveform, ChevronDown, Disc3, Info, Layers, ListMusic, Mic2, Palette, SlidersHorizontal, Sparkles, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../player/PlayerContext'
import { useApp } from '../../context/AppContext'
import { useTheme } from '../../theme/theme'
import { hiResThumb } from '../../services/api'
import * as Q from '../../player/queue'
import type { QueueItem } from '../../player/queue'
import { Cover, Dialog, Spinner } from '../../ui/primitives'
import { TLink, withViewTransition } from '../../ui/navigation'
import { CastButton, LikeButton, ProgressBar, SleepTimerMenu, TransportControls, VolumeControl } from './controls'
import { currentCover } from './PlayerBar'
import { LyricsPanel } from './LyricsPanel'
import { VideoView } from '../../features/video/VideoView'
import { useCurrentVideo, useVideoPreference } from '../../features/video/useCurrentVideo'
import { QueuePanel } from './QueuePanel'
import { RelatedPanel } from './RelatedPanel'
import { VersionsPanel } from './VersionsPanel'
import { canHaveVersions } from '../../features/versions/versions'
import { CreditsPanel, useCreditsSummary } from './CreditsPanel'
import { QualityBadge, useQualityLabel } from './QualityBadge'
import { SkinShell } from './skins/SkinShell'
import { showsAmbient } from './skins/skins'
import { EqualizerPanel } from './EqualizerPanel'
import { Visualizer } from './Visualizer'
import { ArtistLinks, SongActionsMenu } from '../music'
import { ArtistNameLinks } from '../../features/artist/artistLinks'
import { DevicePicker } from '../../features/connect/DevicePicker'
import { SpeedMenu } from '../../features/playback/SpeedMenu'
import { AddToPlaylistButton } from '../../features/playlists/AddToPlaylistButton'
import { ListenLaterButton } from '../../features/playback/ListenLaterButton'
import { MiniPlayerButton } from '../../features/miniplayer/MiniPlayer'
import { useSwipe } from '../../ui/useSwipe'
import { albumHref, useCurrentAlbum } from '../../features/album/songAlbum'
import { useMediaQuery } from '../../ui/useMediaQuery'

const SkinPicker = lazy(() => import('./skins/SkinPicker').then((m) => ({ default: m.SkinPicker })))
const SkinnedPlayer = lazy(() => import('./skins/SkinnedPlayer').then((m) => ({ default: m.SkinnedPlayer })))

type Tab = 'lyrics' | 'queue' | 'related' | 'versions' | 'credits'

/** Pestañas disponibles para lo que suena, en orden (deslizar a la izquierda = la siguiente). */
function useTabs(cur: QueueItem | null): Tab[] {
  const { hasFeature } = useApp()
  if (!cur) return []
  const known = !!relatedId(cur)
  const versions = known && hasFeature('versions') && (cur.kind === 'local' || canHaveVersions(cur.song))
  return [
    ...(cur.kind === 'remote' ? ['lyrics' as const] : []),
    'queue',
    ...(known ? ['related' as const] : []),
    ...(versions ? ['versions' as const] : []),
    ...(known ? ['credits' as const] : []),
  ]
}

/** Canción de YouTube con la que buscar relacionadas (los archivos del servidor, si la conocen). */
function relatedId(cur: QueueItem): string | null {
  return cur.kind === 'remote' ? cur.song.videoId : cur.track.videoId || null
}

/**
 * Vista "Ahora suena" a pantalla completa (<dialog> modal: foco atrapado y Esc nativos).
 * Fondo desenfocado animado a partir de la carátula y paneles de letra/cola/ecualizador.
 */
export function NowPlaying() {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const app = useApp()
  const theme = useTheme()
  const ref = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<Tab>('queue')
  // Hoja de letra/cola en móvil (en escritorio se ven en el panel lateral)
  const [mobileTab, setMobileTab] = useState<Tab | null>(null)
  const open = app.nowPlayingOpen && !!p.current

  // useLayoutEffect: abrir/cerrar en el mismo commit para que la View Transition capture el cambio
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const curTabs = useTabs(p.current).join()
  useLayoutEffect(() => {
    if (open && curTabs && !curTabs.split(',').includes(tab)) setTab('queue')
  }, [open, curTabs, tab])

  useLayoutEffect(() => {
    if (!open) setMobileTab(null)
  }, [open])

  // Al navegar desde aquí (artista, álbum, menú de la canción…) se minimiza para que se vea la página
  const location = useLocation()
  // Con la ruta además de la clave: al ir atrás o cambiar la dirección a mano la clave puede repetirse ("default")
  const where = `${location.key}|${location.pathname}${location.search}`
  const lastWhere = useRef(where)
  useEffect(() => {
    if (lastWhere.current === where) return
    lastWhere.current = where
    if (app.nowPlayingOpen) app.setNowPlayingOpen(false)
  }, [where]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => withViewTransition(() => app.setNowPlayingOpen(false))
  const showPanel = (which: Tab) => {
    if (window.matchMedia('(min-width: 1024px)').matches) setTab(which)
    else setMobileTab(which)
  }
  const showQueue = () => showPanel('queue')
  // Deslizar hacia abajo minimiza; hacia arriba abre la cola
  const swipeRoot = useSwipe<HTMLDivElement>({
    onSwipeDown: mobileTab ? () => setMobileTab(null) : close,
    onSwipeUp: showQueue,
    feedback: mobileTab ? undefined : 'down',
    enabled: open,
  })
  // Sobre la carátula: izquierda = siguiente, derecha = anterior
  const swipeCover = useSwipe<HTMLDivElement>({ onSwipeLeft: () => p.next(), onSwipeRight: () => p.previous(), feedback: 'x', enabled: open })
  const cur = p.current
  const cover = hiResThumb(currentCover(p), 720)
  // Álbum (para el enlace de la cabecera): si la canción no lo trae se pregunta al abrir
  const { album } = useCurrentAlbum(cur, open)
  // Vídeo (servidor 1.4.9): solo si el elemento lo tiene; la preferencia se recuerda
  const video = useCurrentVideo(open)
  const [videoOn, setVideoOn] = useVideoPreference()
  const showVideo = !!video && videoOn
  // El fondo se desenfoca a partir de una miniatura: con 70 px de desenfoque no se nota la diferencia
  const ambient = hiResThumb(currentCover(p), 120)
  // Solo se monta lo que se ve: en móvil el panel lateral (cola o letra) no existe
  const wide = useMediaQuery('(min-width: 1024px)')
  const showVisualizer = useMediaQuery('(min-width: 640px)') && theme.visualizer

  const quality = useQualityLabel(cur)
  const roomy = useMediaQuery('(min-height: 541px)')
  const skin = roomy ? theme.playerSkin : 'cover'
  const openTab = wide ? tab : mobileTab
  const toggleMobile = (which: Tab) => setMobileTab(mobileTab === which ? null : which)

  return (
    <dialog
      ref={ref}
      className="now-playing"
      aria-label={t('nowPlaying.title')}
      // React propaga close/cancel de los diálogos anidados (ecualizador, etc.): solo los propios
      onClose={(e) => { if (e.target === e.currentTarget && app.nowPlayingOpen) app.setNowPlayingOpen(false) }}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); close() }}
    >
      {open && cur && skin !== 'cover' && (
        <SkinShell skin={skin} cover={hiResThumb(currentCover(p), 120)} className="relative h-full w-full overflow-clip">
          {showsAmbient(skin) && ambient && (
            <div className="absolute inset-0 overflow-hidden" aria-hidden>
              <div className="np-ambient drift absolute inset-[-20%]">
                <img src={ambient} alt="" className="np-ambient-img" referrerPolicy="no-referrer" decoding="async" />
              </div>
              <div className="absolute inset-0 bg-gradient-to-b from-bg/30 via-bg/60 to-bg" />
            </div>
          )}
          <div ref={swipeRoot} className="relative h-full grid grid-rows-[minmax(0,1fr)] grid-cols-[minmax(0,1fr)] lg:grid-cols-2 lg:gap-8 lg:px-8 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="flex min-h-0 min-w-0">
              <Suspense fallback={null}><SkinnedPlayer
                skin={skin}
                cur={cur}
                cover={cover}
                artist={<ArtistLine cur={cur} />}
                place={<PlaceLine cur={cur} album={album} />}
                details={<><CreditsSummary cur={cur} onOpen={() => showPanel('credits')} /><QualityBadge cur={cur} /></>}
                tech={quality ?? ''}
                video={showVideo ? <VideoView src={video.src} aspect={video.aspect} /> : null}
                swipeRef={swipeCover}
                showQueue={() => (wide ? setTab('queue') : toggleMobile('queue'))}
                showInfo={() => { if (relatedId(cur)) showPanel('credits') }}
                bar={
                  <div className="face-bar">
                    <button type="button" className="icon-btn" onClick={close} aria-label={t('nowPlaying.close')} autoFocus>
                      <ChevronDown className="size-6" aria-hidden />
                    </button>
                    <span className="flex-1" />
                    <SkinButton cover={cover} />
                    {cur.kind === 'remote' && <SongActionsMenu song={cur.song} triggerClassName="icon-btn" />}
                  </div>
                }
                tools={
                  <>
                    <PlaybackError cur={cur} />
                    <div className="face-extra">
                      <div className="face-tools"><PlayerTools cur={cur} video={!!video} videoOn={videoOn} setVideoOn={setVideoOn} visualizer={false} /></div>
                    </div>
                    {!wide && <PanelDock cur={cur} open={mobileTab} toggle={toggleMobile} />}
                  </>
                }
                panel={!wide && openTab ? (
                  <SkinPanel cur={cur} tab={openTab} setTab={setMobileTab} />
                ) : null}
                queue={wide ? null : <QueuePanel />}
              /></Suspense>
            </div>
            {wide && (
              <section data-part="panel" className="flex flex-col min-h-0 self-center w-full h-[86dvh] p-5">
                <div className="flex items-center justify-between gap-2">
                  <Tabs tab={tab} setTab={setTab} cur={cur} />
                  <EqualizerButton />
                </div>
                <div className="flex-1 min-h-0 mt-4"><PanelContent tab={tab} setTab={setTab} cur={cur} /></div>
              </section>
            )}
          </div>
        </SkinShell>
      )}
      {open && cur && skin === 'cover' && (
        <div ref={swipeRoot} className="relative h-full w-full overflow-hidden">
          {/* Fondo ambiental desde la carátula */}
          <div className="absolute inset-0 -z-0 overflow-hidden" aria-hidden>
            {ambient && (
              <div className="np-ambient drift absolute inset-[-20%]">
                <img src={ambient} alt="" className="np-ambient-img" referrerPolicy="no-referrer" decoding="async" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-bg/30 via-bg/60 to-bg" />
          </div>

          <div className="relative z-10 flex h-full flex-col px-4 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-2 h-12">
              <button type="button" className="icon-btn" onClick={close} aria-label={t('nowPlaying.close')} autoFocus>
                <ChevronDown className="size-6" aria-hidden />
              </button>
              <p className="flex-1 text-center text-xs font-semibold uppercase tracking-[0.14em] text-muted truncate">
                <PlaceLine cur={cur} album={album} />
              </p>
              <SkinButton cover={cover} />
              {cur.kind === 'remote' ? <SongActionsMenu song={cur.song} triggerClassName="icon-btn" /> : <span className="size-10" />}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 lg:gap-12 items-center py-4">
              {/* Columna principal */}
              <div className="flex flex-col items-center justify-center min-h-0 min-w-0 gap-6 max-w-xl w-full mx-auto [@media(orientation:landscape)_and_(max-height:540px)]:flex-row [@media(orientation:landscape)_and_(max-height:540px)]:max-w-none [@media(orientation:landscape)_and_(max-height:540px)]:gap-6">
                <div className="relative w-full max-w-[min(26rem,70vw,46dvh)] [@media(orientation:landscape)_and_(max-height:540px)]:max-w-[min(60dvh,40vw)] shrink-0" style={{ viewTransitionName: 'now-cover' }} ref={swipeCover}>
                  {showVideo
                    ? <VideoView src={video.src} aspect={video.aspect} />
                    : <Cover src={cover} size={720} rounded="rounded-[2rem]" priority className={`w-full h-auto max-w-full aspect-square object-cover shadow-lift transition-[scale] duration-500 ${p.playback.isPlaying ? 'scale-100' : 'scale-[0.94]'}`} icon={<Disc3 className="size-1/3" />} />}
                </div>
                <div className="w-full min-w-0">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h1 className="text-2xl sm:text-3xl font-extrabold truncate">{Q.itemTitle(cur)}</h1>
                      <p className="text-base text-muted truncate mt-0.5">
                        <ArtistLine cur={cur} />
                      </p>
                      <CreditsSummary cur={cur} onOpen={() => showPanel('credits')} />
                    </div>
                    <LikeButton className="icon-btn" />
                  </div>
                  <div className="mt-4"><ProgressBar /></div>
                  <QualityBadge cur={cur} />
                  <div className="mt-3"><TransportControls size="lg" /></div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <VolumeControl className="max-sm:hidden" />
                    <div className="flex flex-wrap items-center justify-center gap-1 max-sm:w-full max-sm:justify-between">
                      <PlayerTools cur={cur} video={!!video} videoOn={videoOn} setVideoOn={setVideoOn} />
                    </div>
                  </div>
                  <PlaybackError cur={cur} />
                  {showVisualizer && (
                    <div className="mt-5 h-16">
                      <Visualizer getAnalyser={p.analyser} playing={p.playback.isPlaying} />
                    </div>
                  )}
                </div>
              </div>

              {/* Panel lateral (sin backdrop-filter: el fondo ya está desenfocado y se mueve) */}
              {wide && <div className="flex flex-col min-h-0 h-full max-h-[78dvh] np-panel rounded-3xl border border-line/50 p-5">
                <div className="flex items-center justify-between gap-2">
                  <Tabs tab={tab} setTab={setTab} cur={cur} />
                  <EqualizerButton />
                </div>
                <div className="flex-1 min-h-0 mt-4">
                  <PanelContent tab={tab} setTab={setTab} cur={cur} />
                </div>
              </div>}
            </div>

            {/* Paneles en móvil */}
            {!wide && <MobilePanels cur={cur} mobileTab={mobileTab} setMobileTab={setMobileTab} />}
          </div>
        </div>
      )}
    </dialog>
  )
}

function PlaceLine({ cur, album }: { cur: QueueItem; album: ReturnType<typeof useCurrentAlbum>['album'] }) {
  const { t } = useTranslation('player')
  return (
    <>
      {cur.kind === 'local' ? t('nowPlaying.fromDownloads', { playlist: cur.playlist })
        : album?.id && album.name ? <TLink to={albumHref(album.id)} className="hover:underline hover:text-fg" title={t('nowPlaying.goToAlbum')}>{t('nowPlaying.fromAlbum', { album: album.name })}</TLink>
        : cur.song.album?.name ? t('nowPlaying.fromAlbum', { album: cur.song.album.name }) : t('nowPlaying.title')}
    </>
  )
}

function ArtistLine({ cur }: { cur: QueueItem }) {
  return (
    <>
      {cur.kind === 'remote' ? <ArtistLinks song={cur.song} /> : (
        <>
          {cur.track.artist && <><ArtistNameLinks text={cur.track.artist} />{' · '}</>}
          <TLink to={`/local/${encodeURIComponent(cur.playlist)}`} className="hover:underline">{cur.playlist}</TLink>
        </>
      )}
    </>
  )
}

function PlayerTools({ cur, video, videoOn, setVideoOn, visualizer = true }: { cur: QueueItem; video: boolean; videoOn: boolean; setVideoOn: (on: boolean) => void; visualizer?: boolean }) {
  const { t } = useTranslation('player')
  const theme = useTheme()
  return (
    <>
      {cur.kind === 'remote' && <AddToPlaylistButton song={cur.song} />}
      {cur.kind === 'remote' && <ListenLaterButton song={cur.song} />}
      <SpeedMenu />
      <SleepTimerMenu />
      <MiniPlayerButton />
      {video && (
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          aria-pressed={videoOn}
          aria-label={t('video.toggle')}
          title={t(videoOn ? 'video.hide' : 'video.show')}
          onClick={() => setVideoOn(!videoOn)}
        >
          <Video className={`size-5 ${videoOn ? 'text-accent' : ''}`} aria-hidden />
        </button>
      )}
      {visualizer && (
        <button
          type="button"
          className="icon-btn icon-btn-sm max-sm:hidden"
          aria-pressed={theme.visualizer}
          aria-label={t('visualizer')}
          title={t(theme.visualizer ? 'visualizerOff' : 'visualizerOn')}
          onClick={() => theme.setVisualizer(!theme.visualizer)}
        >
          <AudioWaveform className={`size-5 ${theme.visualizer ? 'text-accent' : ''}`} aria-hidden />
        </button>
      )}
      <CastButton />
      <DevicePicker className="icon-btn" />
    </>
  )
}

function PlaybackError({ cur }: { cur: QueueItem }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const app = useApp()
  if (!p.playback.error) return null
  return (
    <p className="mt-3 text-sm text-danger" role="alert">
      {p.playback.error}
      {cur.kind === 'remote' && app.isAdmin && app.hasFeature('activity') && (
        <>
          {' '}
          <TLink
            to={`/status?section=activity&video=${encodeURIComponent(cur.song.videoId)}`}
            className="underline underline-offset-2 font-semibold"
            onClick={() => app.setNowPlayingOpen(false)}
          >
            {t('errors.diagnose')}
          </TLink>
        </>
      )}
    </p>
  )
}

function SkinButton({ cover, className = 'icon-btn' }: { cover: string | null; className?: string }) {
  const { t } = useTranslation('skins')
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-expanded={open} aria-label={t('title')} title={t('title')} onClick={() => setOpen(true)}>
        <Palette className="size-5" aria-hidden />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('title')} wide>
        <Suspense fallback={<Spinner className="size-6" />}><SkinPicker cover={cover} /></Suspense>
      </Dialog>
    </>
  )
}

/** «1975 · Escrita por …» bajo el artista; al pulsarlo se abren los créditos. */
function CreditsSummary({ cur, onOpen }: { cur: QueueItem; onOpen: () => void }) {
  const { t } = useTranslation('player')
  const summary = useCreditsSummary(relatedId(cur))
  if (!summary) return null
  return (
    <button type="button" className="mt-0.5 block max-w-full truncate text-left text-xs text-subtle hover:text-fg hover:underline" onClick={onOpen} title={t('credits.open')}>
      {summary}
    </button>
  )
}

/** Contenido de la pestaña; deslizar a izquierda o derecha pasa a la pestaña de al lado. */
function PanelContent({ tab, setTab, cur }: { tab: Tab; setTab: (t: Tab) => void; cur: QueueItem }) {
  const tabs = useTabs(cur)
  const i = tabs.indexOf(tab)
  const swipe = useSwipe<HTMLDivElement>({
    onSwipeLeft: i >= 0 && i < tabs.length - 1 ? () => setTab(tabs[i + 1]) : undefined,
    onSwipeRight: i > 0 ? () => setTab(tabs[i - 1]) : undefined,
    feedback: 'x',
  })
  const rid = relatedId(cur)
  return (
    <div ref={swipe} className="h-full min-h-0">
      {tab === 'lyrics' && cur.kind === 'remote' ? <LyricsPanel videoId={cur.song.videoId} large />
        : tab === 'related' && rid ? <RelatedPanel videoId={rid} title={Q.itemTitle(cur)} />
        : tab === 'versions' && rid ? <VersionsPanel videoId={rid} title={Q.itemTitle(cur)} />
        : tab === 'credits' && rid ? (
          <CreditsPanel
            videoId={rid}
            title={Q.itemTitle(cur)}
            artist={cur.kind === 'remote' ? cur.song.artist : cur.track.artist || ''}
            album={cur.kind === 'remote' ? cur.song.album : cur.track.album ? { name: cur.track.album } : null}
          />
        )
        : <QueuePanel />}
    </div>
  )
}

function PanelDock({ cur, open, toggle }: { cur: QueueItem; open: Tab | null; toggle: (which: Tab) => void }) {
  const { t } = useTranslation('player')
  const items = useTabItems(cur)
  return (
    <div className="panel-dock" role="group" aria-label={t('tabs.label')}>
      {items.map((it) => (
        <button key={it.id} type="button" className="dock-btn" aria-pressed={open === it.id} onClick={() => toggle(it.id)}>
          <it.icon className="size-5" aria-hidden /> {it.label}
        </button>
      ))}
      <EqualizerButton short />
    </div>
  )
}

function SkinPanel({ cur, tab, setTab }: { cur: QueueItem; tab: Tab; setTab: (t: Tab | null) => void }) {
  const { t } = useTranslation('player')
  const swipe = useSwipe<HTMLDivElement>({ onSwipeDown: () => setTab(null), feedback: 'down' })
  return (
    <div ref={swipe} data-part="panel" className="panel-face">
      <div className="flex items-center justify-between gap-2 mb-2">
        <Tabs tab={tab} setTab={setTab} cur={cur} />
        <button type="button" className="icon-btn icon-btn-sm" onClick={() => setTab(null)} aria-label={t('tabs.closePanel')}><ChevronDown className="size-5" aria-hidden /></button>
      </div>
      <div className="flex-1 min-h-0"><PanelContent tab={tab} setTab={setTab} cur={cur} /></div>
    </div>
  )
}

function MobilePanels({ cur, mobileTab, setMobileTab }: { cur: QueueItem; mobileTab: Tab | null; setMobileTab: (t: Tab | null) => void }) {
  const { t } = useTranslation('player')
  // Deslizar la hoja hacia abajo (con la lista arriba del todo) la cierra
  const swipeSheet = useSwipe<HTMLDivElement>({ onSwipeDown: () => setMobileTab(null), feedback: 'down', enabled: !!mobileTab })
  return (
    <div className="lg:hidden">
      <PanelDock cur={cur} open={mobileTab} toggle={(which) => setMobileTab(mobileTab === which ? null : which)} />
      {mobileTab && (
        // Tocar fuera de la hoja la cierra (como los diálogos)
        <button type="button" tabIndex={-1} className="np-sheet-scrim fixed inset-0 z-20 cursor-default" aria-label={t('tabs.closePanel')} onClick={() => setMobileTab(null)} />
      )}
      {mobileTab && (
        <div ref={swipeSheet} className="np-sheet fixed inset-x-0 bottom-0 z-20 h-[72dvh] rounded-t-3xl border-t border-line/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <Tabs tab={mobileTab} setTab={setMobileTab} cur={cur} />
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMobileTab(null)} aria-label={t('tabs.closePanel')}><ChevronDown className="size-5" aria-hidden /></button>
          </div>
          <div className="flex-1 min-h-0"><PanelContent tab={mobileTab} setTab={setMobileTab} cur={cur} /></div>
        </div>
      )}
    </div>
  )
}

/** El ecualizador se abre en una ventana modal propia (hoja inferior en móvil) para tener sitio. */
function EqualizerButton({ short = false }: { short?: boolean }) {
  const { t } = useTranslation('player')
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={short ? 'dock-btn' : 'chip'} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {short ? <SlidersHorizontal className="size-5" aria-hidden /> : <AudioLines className="size-4" aria-hidden />} {short ? t('tabs.eqShort') : t('tabs.eq')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('tabs.eq')} wide>
        <EqualizerPanel />
      </Dialog>
    </>
  )
}

function useTabItems(cur: QueueItem) {
  const { t } = useTranslation('player')
  const meta: Record<Tab, { label: string; icon: typeof Mic2 }> = {
    lyrics: { label: t('tabs.lyrics'), icon: Mic2 },
    queue: { label: t('tabs.queue'), icon: ListMusic },
    related: { label: t('tabs.related'), icon: Sparkles },
    versions: { label: t('tabs.versions'), icon: Layers },
    credits: { label: t('tabs.credits'), icon: Info },
  }
  return useTabs(cur).map((id) => ({ id, ...meta[id] }))
}

function Tabs({ tab, setTab, cur }: { tab: Tab; setTab: (t: Tab) => void; cur: QueueItem }) {
  const { t } = useTranslation('player')
  const items = useTabItems(cur)
  // Si no caben todas, que se vea la elegida (p. ej. «Créditos» al abrirla desde el resumen)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    const list = listRef.current
    if (!el || !list) return
    const left = el.offsetLeft - list.offsetLeft
    if (left < list.scrollLeft || left + el.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 8), behavior: 'smooth' })
    }
  }, [tab])
  return (
    <div ref={listRef} role="tablist" aria-label={t('tabs.label')} className="flex gap-1.5 overflow-x-auto min-w-0 no-scrollbar">
      {items.map((it) => (
        <button key={it.id} type="button" role="tab" aria-selected={tab === it.id} className="chip" onClick={() => setTab(it.id)}>
          <it.icon className="size-4" aria-hidden /> {it.label}
        </button>
      ))}
    </div>
  )
}
