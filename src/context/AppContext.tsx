import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  AuthStatus, Feature, HealthInfo, Me, ScheduleInput, Song,
  checkAuthNow, getAuthStatus, getBackendUrl, getHealth, getMe, logout as apiLogout,
} from '../services/api'
import { toast, ToastKind } from '../ui/toast'
import { clearAsyncCache } from '../ui/useAsync'
import { clearLibraryPlaylists } from '../features/playlists/libraryPlaylists'

export interface ScheduleDraft extends Partial<ScheduleInput> {
  type: 'playlist' | 'podcast'
  source_id: string
  name: string
}

export interface AppApi {
  backendUrl: string
  refreshBackend: () => void
  health: HealthInfo | null
  healthError: boolean
  /** El servidor anuncia la función en /api/health → features (v1.3.0+). */
  hasFeature: (f: Feature) => boolean
  me: Me | null
  isAdmin: boolean
  /** Autenticado en YouTube Music */
  isAuthenticated: boolean
  authStatus: AuthStatus | null
  checkingAuth: boolean
  refreshAuth: () => Promise<void>
  checkCookies: () => Promise<AuthStatus | null>
  logoutYt: () => Promise<void>

  // Diálogos globales
  loginOpen: boolean
  requestLogin: () => void
  closeLogin: () => void
  songToAdd: Song | null
  openAddToPlaylist: (song: Song) => void
  closeAddToPlaylist: () => void
  scheduleDraft: ScheduleDraft | null
  openScheduleDraft: (d: ScheduleDraft) => void
  closeScheduleDraft: () => void
  saveQueueOpen: boolean
  setSaveQueueOpen: (v: boolean) => void
  nowPlayingOpen: boolean
  setNowPlayingOpen: (v: boolean) => void

  notify: (message: string, kind?: ToastKind) => void
}

const AppContext = createContext<AppApi | null>(null)

export function useApp(): AppApi {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}

/** Compatibilidad con componentes que usaban useUi(). */
export const useUi = useApp

export function AppProvider({ children }: { children: ReactNode }) {
  const [backendUrl, setBackendUrlState] = useState(getBackendUrl())
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const [healthError, setHealthError] = useState(false)
  const [me, setMe] = useState<Me | null>(null)
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [loginOpen, setLoginOpen] = useState(false)
  const [songToAdd, setSongToAdd] = useState<Song | null>(null)
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null)
  const [saveQueueOpen, setSaveQueueOpen] = useState(false)
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false)

  const refreshAuth = useCallback(async () => {
    setCheckingAuth(true)
    try {
      setAuthStatus(await getAuthStatus())
    } catch {
      setAuthStatus(null)
    } finally {
      setCheckingAuth(false)
    }
  }, [])

  const loadBackendInfo = useCallback(() => {
    getHealth().then((h) => {
      setHealth(h)
      setHealthError(false)
    }).catch(() => {
      setHealth(null)
      setHealthError(true)
    })
    getMe().then(setMe).catch(() => setMe(null))
    refreshAuth()
  }, [refreshAuth])

  useEffect(() => {
    loadBackendInfo()
  }, [backendUrl, loadBackendInfo])

  // Revisar el estado de las cookies periódicamente (el backend también lo hace)
  useEffect(() => {
    const id = window.setInterval(() => {
      getAuthStatus().then(setAuthStatus).catch(() => undefined)
    }, 30 * 60_000)
    return () => window.clearInterval(id)
  }, [])

  const checkCookies = useCallback(async () => {
    try {
      const s = await checkAuthNow()
      setAuthStatus(s)
      return s
    } catch {
      // Backend antiguo sin /api/auth/check
      await refreshAuth()
      return null
    }
  }, [refreshAuth])

  const logoutYt = useCallback(async () => {
    await apiLogout()
    await refreshAuth()
  }, [refreshAuth])

  const isAuthenticated = !!authStatus?.authenticated
  // Sesión de YouTube cerrada (o de otra cuenta al volver): las playlists guardadas ya no valen
  useEffect(() => { if (!isAuthenticated) clearLibraryPlaylists() }, [isAuthenticated])

  const value = useMemo<AppApi>(() => ({
    backendUrl,
    refreshBackend: () => {
      // La URL o el token han cambiado: recargar la información del servidor
      clearAsyncCache()
      clearLibraryPlaylists()
      setBackendUrlState(getBackendUrl())
      loadBackendInfo()
    },
    health,
    healthError,
    hasFeature: (f: Feature) => !!health?.features?.includes(f),
    me,
    isAdmin: me ? me.is_admin : true,
    isAuthenticated,
    authStatus,
    checkingAuth,
    refreshAuth,
    checkCookies,
    logoutYt,
    loginOpen,
    requestLogin: () => setLoginOpen(true),
    closeLogin: () => setLoginOpen(false),
    songToAdd,
    openAddToPlaylist: (song: Song) => {
      if (!isAuthenticated) {
        setLoginOpen(true)
        return
      }
      setSongToAdd(song)
    },
    closeAddToPlaylist: () => setSongToAdd(null),
    scheduleDraft,
    openScheduleDraft: setScheduleDraft,
    closeScheduleDraft: () => setScheduleDraft(null),
    saveQueueOpen,
    setSaveQueueOpen,
    nowPlayingOpen,
    setNowPlayingOpen,
    notify: (message: string, kind: ToastKind = 'info') => {
      toast(message, kind)
    },
  }), [backendUrl, loadBackendInfo, health, healthError, me, isAuthenticated, authStatus, checkingAuth, refreshAuth, checkCookies, logoutYt, loginOpen, songToAdd, scheduleDraft, saveQueueOpen, nowPlayingOpen])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
