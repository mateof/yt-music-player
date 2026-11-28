import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { SearchBar } from './components/SearchBar'
import { SongList } from './components/SongList'
import { Player } from './components/Player'
import { Settings } from './components/Settings'
import { PodcastView } from './components/PodcastView'
import { LoginModal } from './components/LoginModal'
import { LibraryView } from './components/LibraryView'
import { UserPlaylistView } from './components/UserPlaylistView'
import { LocalPlaylistsView } from './components/LocalPlaylistsView'
import { LocalPlaylistDetailView } from './components/LocalPlaylistDetailView'
import { AddToPlaylistModal } from './components/AddToPlaylistModal'
import { PodcastsLibraryView } from './components/PodcastsLibraryView'
import { ChannelView } from './components/ChannelView'
import { AllPodcastsView } from './components/AllPodcastsView'
import { AllChannelsView } from './components/AllChannelsView'
import { ArtistView } from './components/ArtistView'
import { AlbumView } from './components/AlbumView'
import { DownloadsView } from './components/DownloadsView'
import { Spinner } from './components/Spinner'
import { UiApi, UiContext } from './context/UiContext'
import { JobsProvider, useJobs } from './context/JobsContext'
import { Job, Song, SearchType, searchSongs, getHome, getBackendUrl, getAuthStatus, logout, isMixedContent } from './services/api'

// Vista de Home/Search
function HomeView({ onPodcastClick }: { onPodcastClick: (podcastId: string) => void }) {
  const [searchParams] = useSearchParams()
  const [songs, setSongs] = useState<Song[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const query = searchParams.get('q') || ''
  const type = (searchParams.get('type') as SearchType) || 'songs'

  useEffect(() => {
    let cancelled = false
    const loadContent = async () => {
      setIsSearching(true)
      setError(null)
      try {
        const results = query ? await searchSongs(query, type) : await getHome()
        if (!cancelled) setSongs(results)
      } catch {
        if (!cancelled) {
          setError(isMixedContent()
            ? 'El navegador bloquea el backend HTTP desde esta pagina HTTPS. Revisa la configuracion del servidor.'
            : 'Error al cargar contenido. Verifica la configuracion del servidor.')
        }
      } finally {
        if (!cancelled) setIsSearching(false)
      }
    }
    loadContent()
    return () => {
      cancelled = true
    }
  }, [query, type])

  const typeLabel = type === 'podcasts' ? 'podcasts' : type === 'episodes' ? 'episodios' : 'canciones'

  if (isSearching) {
    return (
      <div className="max-w-3xl mx-auto flex justify-center py-12">
        <Spinner />
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto mb-4 p-4 bg-red-900/50 border border-red-500 rounded-lg text-red-200">
        {error}
      </div>
    )
  }

  return (
    <>
      <SongList
        songs={songs}
        onPodcastClick={onPodcastClick}
        title={query ? `Resultados de ${typeLabel} para "${query}"` : 'Recomendaciones'}
      />
      {songs.length === 0 && (
        <div className="max-w-3xl mx-auto text-center py-12 text-gray-500">
          No se encontraron {typeLabel}. Intenta con otra busqueda.
        </div>
      )}
    </>
  )
}

function PodcastViewWrapper() {
  const { podcastId } = useParams<{ podcastId: string }>()
  const navigate = useNavigate()
  if (!podcastId) return <Navigate to="/" replace />
  return <PodcastView podcastId={podcastId} onBack={() => navigate(-1)} />
}

function LibraryViewWrapper() {
  const navigate = useNavigate()
  return (
    <LibraryView
      onPlaylistClick={(playlistId) => navigate(`/library/playlist/${encodeURIComponent(playlistId)}`)}
      onLikedSongsClick={() => navigate('/library/liked')}
      onBack={() => navigate('/')}
    />
  )
}

function PlaylistViewWrapper() {
  const { playlistId } = useParams<{ playlistId: string }>()
  const navigate = useNavigate()
  return <UserPlaylistView playlistId={playlistId || null} onBack={() => navigate('/library')} />
}

function LocalViewWrapper() {
  const navigate = useNavigate()
  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <button onClick={() => navigate('/')} className="p-2 text-gray-400 hover:text-white transition-colors" aria-label="Volver">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="text-2xl font-bold text-white">Descargas Locales</h1>
      </div>
      <LocalPlaylistsView onSelectPlaylist={(name) => navigate(`/local/${encodeURIComponent(name)}`)} />
    </div>
  )
}

function LocalPlaylistViewWrapper() {
  const { playlistName } = useParams<{ playlistName: string }>()
  const navigate = useNavigate()
  if (!playlistName) return <Navigate to="/local" replace />
  return <LocalPlaylistDetailView playlistName={playlistName} onBack={() => navigate('/local')} />
}

/** Redirige a inicio y pide login si la ruta requiere autenticación de YouTube Music. */
function RequireAuth({ isAuthenticated, checking, onRequireLogin, children }: { isAuthenticated: boolean; checking: boolean; onRequireLogin: () => void; children: JSX.Element }) {
  useEffect(() => {
    if (!checking && !isAuthenticated) onRequireLogin()
  }, [checking, isAuthenticated, onRequireLogin])
  if (checking) return <div className="flex justify-center py-12"><Spinner /></div>
  if (!isAuthenticated) return <Navigate to="/" replace />
  return children
}

interface Toast {
  id: number
  message: string
  kind: 'info' | 'error' | 'success'
}

function DownloadsIndicator() {
  const { activeCount } = useJobs()
  const navigate = useNavigate()
  const location = useLocation()
  const active = location.pathname.startsWith('/downloads')
  return (
    <button
      onClick={() => navigate('/downloads')}
      className={`relative p-2 transition-colors ${active ? 'text-blue-400' : 'text-gray-400 hover:text-white'}`}
      title="Descargas en el servidor"
      aria-label="Descargas en el servidor"
    >
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
      </svg>
      {activeCount > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
          {activeCount}
        </span>
      )}
    </button>
  )
}

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const [showSettings, setShowSettings] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [backendUrl, setBackendUrl] = useState(getBackendUrl())

  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)

  const [songToAdd, setSongToAdd] = useState<Song | null>(null)

  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)

  const notify = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    toastId.current += 1
    const id = toastId.current
    setToasts((t) => [...t.slice(-3), { id, message, kind }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const checkAuth = useCallback(async () => {
    setCheckingAuth(true)
    try {
      const status = await getAuthStatus()
      setIsAuthenticated(status.authenticated)
    } catch {
      setIsAuthenticated(false)
    } finally {
      setCheckingAuth(false)
    }
  }, [])

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  const requestLogin = useCallback(() => setShowLogin(true), [])

  const ui: UiApi = useMemo(() => ({
    isAuthenticated,
    requestLogin,
    openAddToPlaylist: (song: Song) => {
      if (!isAuthenticated) {
        setShowLogin(true)
        return
      }
      setSongToAdd(song)
    },
    notify,
  }), [isAuthenticated, requestLogin, notify])

  const onJobFinished = useCallback((job: Job) => {
    if (job.status === 'completed') {
      notify(`Descarga "${job.playlist_name}" completada: ${job.success} nuevas, ${job.skipped} ya existian, ${job.failed} fallidas`, job.failed ? 'error' : 'success')
    } else if (job.status === 'failed') {
      notify(`La descarga "${job.playlist_name}" ha fallado`, 'error')
    }
  }, [notify])

  const handleSearch = (query: string, type: SearchType) => {
    navigate(`/?q=${encodeURIComponent(query)}&type=${type}`)
  }

  const handleSettingsSave = () => {
    setBackendUrl(getBackendUrl())
    navigate('/')
    checkAuth()
  }

  const handleLogout = async () => {
    try {
      await logout()
      setIsAuthenticated(false)
      if (location.pathname.startsWith('/library') || location.pathname.startsWith('/podcasts')) {
        navigate('/')
      }
    } catch {
      notify('No se pudo cerrar la sesion', 'error')
    }
  }

  const isLibrary = location.pathname.startsWith('/library')
  const isLocal = location.pathname.startsWith('/local')
  const isPodcasts = location.pathname.startsWith('/podcasts') || location.pathname.startsWith('/channel')
  const showSearchBar = location.pathname === '/'

  const authed = (el: JSX.Element) => (
    <RequireAuth isAuthenticated={isAuthenticated} checking={checkingAuth} onRequireLogin={requestLogin}>{el}</RequireAuth>
  )

  return (
    <UiContext.Provider value={ui}>
      <JobsProvider onJobFinished={onJobFinished}>
        <div className="min-h-screen bg-gray-900 pb-36">
          <header className="bg-gradient-to-b from-red-900 to-gray-900 py-8 px-4">
            <div className="max-w-3xl mx-auto">
              <div className="flex items-center justify-between mb-6 gap-2">
                <h1
                  onClick={() => navigate('/')}
                  className="text-2xl sm:text-3xl font-bold text-white cursor-pointer hover:text-red-400 transition-colors"
                >
                  YT Music
                </h1>
                <div className="flex items-center gap-0.5 sm:gap-2">
                  <button
                    onClick={() => navigate('/local')}
                    className={`p-2 transition-colors ${isLocal ? 'text-green-400' : 'text-gray-400 hover:text-white'}`}
                    title="Descargas Locales"
                    aria-label="Descargas Locales"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                    </svg>
                  </button>

                  <DownloadsIndicator />

                  <button
                    onClick={() => (isAuthenticated ? navigate('/library') : setShowLogin(true))}
                    className={`p-2 transition-colors ${isLibrary ? 'text-red-400' : 'text-gray-400 hover:text-white'}`}
                    title={isAuthenticated ? 'Tu Biblioteca' : 'Iniciar sesion para ver tu biblioteca'}
                    aria-label="Biblioteca"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                  </button>

                  <button
                    onClick={() => (isAuthenticated ? navigate('/podcasts') : setShowLogin(true))}
                    className={`p-2 transition-colors ${isPodcasts ? 'text-purple-400' : 'text-gray-400 hover:text-white'}`}
                    title={isAuthenticated ? 'Podcasts y Canales' : 'Iniciar sesion para ver podcasts'}
                    aria-label="Podcasts y Canales"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  </button>

                  {!checkingAuth && (
                    isAuthenticated ? (
                      <button onClick={handleLogout} className="p-2 text-green-400 hover:text-green-300 transition-colors" title="Cerrar sesion" aria-label="Cerrar sesion">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </button>
                    ) : (
                      <button onClick={() => setShowLogin(true)} className="p-2 text-gray-400 hover:text-white transition-colors" title="Iniciar sesion" aria-label="Iniciar sesion">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                      </button>
                    )
                  )}

                  <button onClick={() => setShowSettings(true)} className="p-2 text-gray-400 hover:text-white transition-colors" title="Configuracion" aria-label="Configuracion">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-gray-500 mb-4">
                <span className="truncate">Servidor: {backendUrl}</span>
                {isAuthenticated && (
                  <span className="px-2 py-0.5 bg-green-900/50 text-green-400 rounded-full flex-shrink-0">Conectado</span>
                )}
                {isMixedContent(backendUrl) && (
                  <button onClick={() => setShowSettings(true)} className="px-2 py-0.5 bg-yellow-900/50 text-yellow-300 rounded-full flex-shrink-0">
                    HTTP bloqueado
                  </button>
                )}
              </div>

              {showSearchBar && (
                <SearchBar
                  onSearch={handleSearch}
                  isLoading={false}
                  initialQuery={searchParams.get('q') || ''}
                  initialType={(searchParams.get('type') as SearchType) || 'songs'}
                />
              )}
            </div>
          </header>

          <main className="px-4 py-6">
            <Routes>
              <Route path="/" element={<HomeView onPodcastClick={(id) => navigate(`/podcast/${encodeURIComponent(id)}`)} />} />
              <Route path="/podcast/:podcastId" element={<PodcastViewWrapper />} />
              <Route path="/artist/:artistId" element={<ArtistView />} />
              <Route path="/album/:albumId" element={<AlbumView />} />
              <Route path="/library" element={authed(<LibraryViewWrapper />)} />
              <Route path="/library/liked" element={authed(<PlaylistViewWrapper />)} />
              <Route path="/library/playlist/:playlistId" element={authed(<PlaylistViewWrapper />)} />
              <Route path="/local" element={<LocalViewWrapper />} />
              <Route path="/local/:playlistName" element={<LocalPlaylistViewWrapper />} />
              <Route path="/downloads" element={<DownloadsView />} />
              <Route path="/podcasts" element={authed(<PodcastsLibraryView />)} />
              <Route path="/podcasts/all" element={authed(<AllPodcastsView />)} />
              <Route path="/channels/all" element={authed(<AllChannelsView />)} />
              <Route path="/channel/:channelId" element={<ChannelView />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>

          <Player />

          {/* Notificaciones */}
          <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[60] space-y-2 pointer-events-none">
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                className={`pointer-events-auto p-3 rounded-lg shadow-lg text-sm border ${
                  t.kind === 'error'
                    ? 'bg-red-900/90 border-red-600 text-red-100'
                    : t.kind === 'success'
                      ? 'bg-green-900/90 border-green-600 text-green-100'
                      : 'bg-gray-800/95 border-gray-600 text-gray-100'
                }`}
              >
                {t.message}
              </div>
            ))}
          </div>

          <Settings isOpen={showSettings} onClose={() => setShowSettings(false)} onSave={handleSettingsSave} />

          <LoginModal isOpen={showLogin} onClose={() => setShowLogin(false)} onSuccess={() => setIsAuthenticated(true)} />

          <AddToPlaylistModal isOpen={songToAdd !== null} onClose={() => setSongToAdd(null)} song={songToAdd} />
        </div>
      </JobsProvider>
    </UiContext.Provider>
  )
}

export default App
