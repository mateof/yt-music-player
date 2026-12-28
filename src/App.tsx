import { ComponentType, Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import { JobsProvider } from './context/JobsContext'
import { AppShell } from './components/shell/AppShell'
import { PlayerBar } from './components/player/PlayerBar'
import { NowPlaying } from './components/player/NowPlaying'
import { LoginDialog, setSharedLoginText } from './components/dialogs/LoginDialog'
import { AddToPlaylistDialog, SaveQueueDialog, ScheduleDialog } from './components/dialogs/dialogs'
import { Toaster } from './ui/Toaster'
import { SkeletonRows, Spinner } from './ui/primitives'
import { toast } from './ui/toast'
import i18n from './i18n'
import { Job } from './services/api'
import { HomeView } from './views/HomeView'
import { useLastfmCallback } from './views/lastfm'
import { ConnectProvider } from './features/connect/ConnectProvider'
import { PartyProvider } from './features/party/PartyProvider'
import { MiniPlayerHost } from './features/miniplayer/MiniPlayer'
import { AlarmRunner } from './features/alarm/AlarmRunner'
import { AppUpdatePrompt } from './features/update/AppUpdate'
import { LikedSongsSync } from './features/likes/likedSongs'
import { PreviewBar } from './features/preview/PreviewBar'

// Vistas cargadas bajo demanda: el arranque solo descarga el shell y la portada
const lazyNamed = <K extends string>(loader: () => Promise<Record<K, ComponentType<never>>>, name: K) =>
  lazy(() => loader().then((m) => ({ default: m[name] as ComponentType<Record<string, unknown>> })))
const SearchView = lazyNamed(() => import('./views/SearchView'), 'SearchView')
const ExploreView = lazyNamed(() => import('./views/ExploreView'), 'ExploreView')
const MoodView = lazyNamed(() => import('./views/ExploreView'), 'MoodView')
const PlaylistView = lazyNamed(() => import('./views/PlaylistView'), 'PlaylistView') as ComponentType<{ owned?: boolean; liked?: boolean }>
const AlbumView = lazyNamed(() => import('./views/BrowseViews'), 'AlbumView')
const ArtistView = lazyNamed(() => import('./views/BrowseViews'), 'ArtistView')
const ArtistAllView = lazyNamed(() => import('./views/BrowseViews'), 'ArtistAllView')
const VersionsView = lazyNamed(() => import('./features/versions/VersionsView'), 'VersionsView')
const ArtistByNameView = lazyNamed(() => import('./features/artist/ArtistByNameView'), 'ArtistByNameView')
const LibraryView = lazyNamed(() => import('./views/BrowseViews'), 'LibraryView')
const RecentView = lazyNamed(() => import('./views/BrowseViews'), 'RecentView')
const ChannelView = lazyNamed(() => import('./views/PodcastViews'), 'ChannelView')
const PodcastView = lazyNamed(() => import('./views/PodcastViews'), 'PodcastView')
const PodcastsView = lazyNamed(() => import('./views/PodcastViews'), 'PodcastsView')
const DownloadsView = lazyNamed(() => import('./views/LocalViews'), 'DownloadsView')
const LocalPlaylistView = lazyNamed(() => import('./views/LocalViews'), 'LocalPlaylistView')
const LocalView = lazyNamed(() => import('./views/LocalViews'), 'LocalView')
const OfflineView = lazyNamed(() => import('./views/LocalViews'), 'OfflineView')
const SchedulesView = lazyNamed(() => import('./views/AdminViews'), 'SchedulesView')
const UsersView = lazyNamed(() => import('./views/AdminViews'), 'UsersView')
const SettingsView = lazyNamed(() => import('./views/SettingsView'), 'SettingsView')
// v1.3.0
const PartyHostView = lazyNamed(() => import('./views/PartyViews'), 'PartyHostView')
const PartyGuestView = lazyNamed(() => import('./views/PartyViews'), 'PartyGuestView')
const JoinView = lazy(() => import('./views/JoinView'))
const ImportView = lazyNamed(() => import('./views/ImportView'), 'ImportView')
const MixesView = lazyNamed(() => import('./views/MixesView'), 'MixesView')
const WrappedView = lazyNamed(() => import('./views/WrappedView'), 'WrappedView')
const StatusView = lazyNamed(() => import('./views/StatusView'), 'StatusView')
const ListenLaterView = lazyNamed(() => import('./views/ListenLaterView'), 'ListenLaterView')
const AlarmView = lazyNamed(() => import('./views/AlarmView'), 'AlarmView')
const RecognizeView = lazyNamed(() => import('./views/RecognizeView'), 'RecognizeView')

/** Rutas que necesitan la sesión de YouTube Music: abre el login si falta. */
function RequireAuth({ children }: { children: JSX.Element }) {
  const app = useApp()
  useEffect(() => {
    if (!app.checkingAuth && !app.isAuthenticated) app.requestLogin()
  }, [app.checkingAuth, app.isAuthenticated]) // eslint-disable-line react-hooks/exhaustive-deps
  if (app.checkingAuth && !app.authStatus) return <div className="grid place-items-center py-20"><Spinner className="size-7" /></div>
  if (!app.isAuthenticated) return <Navigate to="/" replace />
  return children
}

/** Share target (Android): Cookie-Editor → Compartir → YT Music Player abre el login con el texto. */
function useShareTarget() {
  const app = useApp()
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    // Según la especificación, en GET los parámetros compartidos sustituyen la query de `action`,
    // así que `share-target=1` puede no llegar: detectar también title/text/url.
    if (!qs.has('share-target') && !qs.has('text') && !qs.has('url') && !qs.has('title')) return
    const text = [qs.get('title'), qs.get('text'), qs.get('url')].filter(Boolean).join('\n').trim()
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash || '#/'}`)
    if (text) {
      setSharedLoginText(text)
      app.requestLogin()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

function AppRoutes() {
  useShareTarget()
  useLastfmCallback()
  const onJobFinished = (job: Job) => {
    if (job.status === 'completed') toast(i18n.t('shell:jobs.finished', { name: job.playlist_name, success: job.success, skipped: job.skipped, failed: job.failed }), job.failed ? 'error' : 'success')
    else if (job.status === 'failed') toast(i18n.t('shell:jobs.failed', { name: job.playlist_name }), 'error')
  }
  return (
    <JobsProvider onJobFinished={onJobFinished}>
      <AppShell>
        <Suspense fallback={<div className="pt-16"><SkeletonRows count={8} /></div>}>
        <Routes>
          <Route path="/" element={<HomeView />} />
          <Route path="/search" element={<SearchView />} />
          <Route path="/explore" element={<ExploreView />} />
          <Route path="/mood/:params" element={<MoodView />} />
          <Route path="/artist/:artistId" element={<ArtistView />} />
          <Route path="/artist/:artistId/:section" element={<ArtistAllView />} />
          <Route path="/artist-name/:name" element={<ArtistByNameView />} />
          <Route path="/versions/:videoId" element={<VersionsView />} />
          <Route path="/album/:albumId" element={<AlbumView />} />
          <Route path="/playlist/:playlistId" element={<PlaylistView />} />
          <Route path="/library" element={<RequireAuth><LibraryView /></RequireAuth>} />
          <Route path="/library/liked" element={<RequireAuth><PlaylistView liked /></RequireAuth>} />
          <Route path="/library/playlist/:playlistId" element={<RequireAuth><PlaylistView owned /></RequireAuth>} />
          <Route path="/podcasts" element={<RequireAuth><PodcastsView /></RequireAuth>} />
          <Route path="/podcasts/all" element={<Navigate to="/podcasts" replace />} />
          <Route path="/channels/all" element={<Navigate to="/podcasts" replace />} />
          <Route path="/podcast/:podcastId" element={<PodcastView />} />
          <Route path="/channel/:channelId" element={<ChannelView />} />
          <Route path="/recent" element={<RecentView />} />
          <Route path="/local" element={<LocalView />} />
          <Route path="/local/:playlistName" element={<LocalPlaylistView />} />
          <Route path="/offline" element={<OfflineView />} />
          <Route path="/downloads" element={<DownloadsView />} />
          <Route path="/schedules" element={<SchedulesView />} />
          <Route path="/users" element={<UsersView />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/party" element={<PartyHostView />} />
          <Route path="/import" element={<ImportView />} />
          <Route path="/mixes" element={<MixesView />} />
          <Route path="/wrapped" element={<WrappedView />} />
          <Route path="/status" element={<StatusView />} />
          <Route path="/later" element={<ListenLaterView />} />
          <Route path="/alarm" element={<AlarmView />} />
          <Route path="/recognize" element={<RecognizeView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </AppShell>
      <PlayerBar />
      <NowPlaying />
      <LoginDialog />
      <AddToPlaylistDialog />
      <SaveQueueDialog />
      <ScheduleDialog />
      <MiniPlayerHost />
      <AlarmRunner />
      <LikedSongsSync />
      <PreviewBar />
      <AppUpdatePrompt />
      <Toaster />
    </JobsProvider>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Routes>
        {/* Invitados de una fiesta: página pública sin el resto de la app (solo servidor + código) */}
        <Route path="/party/:code" element={<Suspense fallback={<div className="grid place-items-center py-20"><Spinner className="size-7" /></div>}><PartyGuestView /><Toaster /></Suspense>} />
        {/* Crear cuenta con una invitación (o registro abierto): sin el resto de la app */}
        <Route path="/join" element={<Suspense fallback={<div className="grid place-items-center py-20"><Spinner className="size-7" /></div>}><JoinView /><Toaster /></Suspense>} />
        <Route path="*" element={<ConnectProvider><PartyProvider><AppRoutes /></PartyProvider></ConnectProvider>} />
      </Routes>
    </AppProvider>
  )
}
