import axios, { AxiosInstance } from 'axios'

const STORAGE_KEY = 'yt-music-backend-url'
const TOKEN_KEY = 'yt-music-api-token'
const DEFAULT_URL = 'http://localhost:8000'

function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed
}

function createApiInstance(baseURL: string, token?: string): AxiosInstance {
  const instance = axios.create({ baseURL: normalizeUrl(baseURL) })
  instance.interceptors.request.use((config) => {
    const current = token ?? getApiToken()
    if (current) {
      config.headers.set('X-API-Key', current)
    }
    return config
  })
  return instance
}

export function getBackendUrl(): string {
  return localStorage.getItem(STORAGE_KEY) || DEFAULT_URL
}

export function getApiToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}

let api: AxiosInstance = createApiInstance(getBackendUrl())

export function setBackendUrl(url: string): void {
  const cleanUrl = normalizeUrl(url)
  localStorage.setItem(STORAGE_KEY, cleanUrl)
  api = createApiInstance(cleanUrl)
}

export function setApiToken(token: string): void {
  const clean = token.trim()
  if (clean) {
    localStorage.setItem(TOKEN_KEY, clean)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
  api = createApiInstance(getBackendUrl())
}

/** URL absoluta al backend con `api_key` si hay token (para <audio>, enlaces de descarga y ZIP). */
export function buildBackendUrl(path: string): string {
  const url = `${normalizeUrl(getBackendUrl())}${path}`
  const token = getApiToken()
  if (!token) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}api_key=${encodeURIComponent(token)}`
}

/** True si la pagina se sirve por HTTPS y el backend es HTTP: el navegador bloqueara las peticiones. */
export function isMixedContent(url: string = getBackendUrl()): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:' && /^http:\/\//i.test(url.trim())
}

/** Dispara la descarga de una URL del backend sin salir de la pagina. */
export function triggerDownload(url: string, filename = ''): void {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

export interface HealthInfo {
  status: string
  version: string
  app?: string
  ytdlp_version?: string
  auth_required: boolean
}

export async function getHealth(): Promise<HealthInfo> {
  const response = await api.get<HealthInfo>('/api/health', { timeout: 5000 })
  return response.data
}

/** Comprueba la conexion y, si el backend exige token, que el token sea valido. */
export async function testConnection(url: string, token?: string): Promise<{ ok: boolean; message: string }> {
  const testApi = createApiInstance(url, token ?? getApiToken())
  try {
    let health: HealthInfo | null = null
    try {
      health = (await testApi.get<HealthInfo>('/api/health', { timeout: 5000 })).data
    } catch {
      // Backend antiguo sin /api/health
      await testApi.get('/', { timeout: 5000 })
    }
    if (health?.auth_required) {
      try {
        await testApi.get('/api/auth/status', { timeout: 5000 })
      } catch (e) {
        if (axios.isAxiosError(e) && e.response?.status === 401) {
          return { ok: false, message: 'Conectado, pero el token de acceso es invalido o falta' }
        }
        throw e
      }
    }
    return { ok: true, message: health ? `Conexion exitosa (backend v${health.version})` : 'Conexion exitosa' }
  } catch {
    return { ok: false, message: 'No se pudo conectar al servidor' }
  }
}

export type SearchType = 'songs' | 'podcasts' | 'episodes'

export interface ArtistRef {
  name: string
  id: string | null
}

export interface AlbumRef {
  name: string
  id: string | null
}

export type LikeStatus = 'LIKE' | 'DISLIKE' | 'INDIFFERENT'

export interface Song {
  videoId: string
  podcastId?: string
  title: string
  artist: string
  thumbnail: string | null
  duration: string | null
  durationSeconds: number
  type?: string
  date?: string
  description?: string
  artists?: ArtistRef[]
  artistId?: string | null
  album?: AlbumRef | null
  albumId?: string | null
  setVideoId?: string | null
  likeStatus?: LikeStatus | null
}

export interface Podcast {
  podcastId: string
  title: string
  author: string
  description: string
  thumbnail: string | null
  episodes: Song[]
  type: string
}

export interface SearchResponse {
  results: Song[]
  query?: string
  genre?: string
  type?: SearchType
}

export interface StreamInfo {
  url: string
  contentType: string
  duration: number
  title: string
}

export interface AuthStatus {
  authenticated: boolean
  message: string
  /** Backend >= 1.2: las cookies existen pero YouTube las rechaza */
  expired?: boolean
  /** Backend >= 1.2: se puede deshacer el último "desconectar" */
  can_restore?: boolean
}

export interface AuthResponse {
  success: boolean
  message: string
}

export interface Playlist {
  playlistId: string
  title: string
  thumbnail: string | null
  trackCount: number
}

export interface PlaylistDetail {
  playlistId: string
  title: string
  description: string
  trackCount: number
  thumbnail: string | null
  tracks: Song[]
}

export interface LikedSongs {
  title: string
  trackCount: number
  tracks: Song[]
}

export async function searchSongs(query: string, type: SearchType = 'songs'): Promise<Song[]> {
  const response = await api.get<SearchResponse>('/api/search', {
    params: { q: query, type },
  })
  return response.data.results
}

export async function searchByGenre(genre: string): Promise<Song[]> {
  const response = await api.get<SearchResponse>(`/api/search/genre/${encodeURIComponent(genre)}`)
  return response.data.results
}

export async function getHome(): Promise<Song[]> {
  const response = await api.get<SearchResponse>('/api/home')
  return response.data.results
}

export async function getPodcastDetails(podcastId: string): Promise<Podcast> {
  const response = await api.get<Podcast>(`/api/podcast/${encodeURIComponent(podcastId)}`)
  return response.data
}

export async function getStreamInfo(videoId: string): Promise<StreamInfo> {
  const response = await api.get<StreamInfo>(`/api/stream-info/${encodeURIComponent(videoId)}`)
  return response.data
}

export function getStreamUrl(videoId: string): string {
  return buildBackendUrl(`/api/stream/${encodeURIComponent(videoId)}`)
}

/**
 * Pide al servidor que prepare (descargue a caché) una canción por adelantado.
 * YouTube puede imponer una espera de hasta ~30 s antes de servir audio nuevo; así la
 * siguiente canción de la cola arranca al instante. Fire-and-forget: ignora errores.
 */
export function prefetchSong(videoId: string): void {
  api.post(`/api/prefetch/${encodeURIComponent(videoId)}`).catch(() => undefined)
}

export function getDownloadUrl(videoId: string): string {
  return buildBackendUrl(`/api/download/${encodeURIComponent(videoId)}`)
}

// ============ Autenticación ============

export async function getAuthStatus(): Promise<AuthStatus> {
  const response = await api.get<AuthStatus>('/api/auth/status')
  return response.data
}

export async function login(headersRaw: string): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/api/auth/login', {
    headers_raw: headersRaw,
  })
  return response.data
}

export async function logout(): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/api/auth/logout')
  return response.data
}

/** Restaura las credenciales anteriores al último "desconectar" (backend >= 1.2). */
export async function restoreAuth(): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/api/auth/restore')
  return response.data
}

// ============ Biblioteca (requiere autenticación) ============

export async function getLibraryPlaylists(): Promise<Playlist[]> {
  const response = await api.get<{ playlists: Playlist[] }>('/api/library/playlists')
  return response.data.playlists
}

export async function getLikedSongs(limit: number = 100): Promise<LikedSongs> {
  const response = await api.get<LikedSongs>('/api/library/liked-songs', {
    params: { limit },
  })
  return response.data
}

export async function getPlaylistDetail(playlistId: string): Promise<PlaylistDetail> {
  const response = await api.get<PlaylistDetail>(`/api/library/playlist/${encodeURIComponent(playlistId)}`)
  return response.data
}

export async function removeSongFromPlaylist(
  playlistId: string,
  videoId: string,
  setVideoId?: string | null
): Promise<{ success: boolean; message: string }> {
  const response = await api.delete(
    `/api/library/playlist/${encodeURIComponent(playlistId)}/songs/${encodeURIComponent(videoId)}`,
    { params: setVideoId ? { setVideoId } : {} }
  )
  return response.data
}

export async function rateSong(videoId: string, rating: LikeStatus): Promise<{ success: boolean; rating: LikeStatus }> {
  const response = await api.post(`/api/library/rate/${encodeURIComponent(videoId)}`, { rating })
  return response.data
}

// ============ Descargas al servidor (jobs) ============

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface Job {
  id: string
  type: 'download' | 'sync'
  playlist_name: string
  status: JobStatus
  total: number
  done: number
  success: number
  failed: number
  skipped: number
  current: string | null
  errors: Array<{ track: string; error: string }>
  created_at: string
  finished_at: string | null
  folder: string
}

export interface JobCreatedResponse {
  job_id: string
  status: JobStatus
}

export function isJobActive(job: Pick<Job, 'status'>): boolean {
  return job.status === 'queued' || job.status === 'running'
}

export async function downloadPlaylistToServer(
  playlistName: string,
  tracks: Array<{ videoId: string; title: string; artist?: string }>
): Promise<JobCreatedResponse> {
  const response = await api.post<JobCreatedResponse>('/api/library/download-playlist', {
    playlist_name: playlistName,
    tracks,
  })
  return response.data
}

/** Descarga solo las canciones nuevas de una playlist de YT. Para "me gusta" usar el id `LM`. */
export async function syncPlaylistToServer(playlistId: string, playlistName?: string): Promise<JobCreatedResponse> {
  const response = await api.post<JobCreatedResponse>(
    `/api/library/playlist/${encodeURIComponent(playlistId)}/sync`,
    playlistName ? { playlist_name: playlistName } : {}
  )
  return response.data
}

export async function getJobs(): Promise<Job[]> {
  const response = await api.get<{ jobs: Job[] }>('/api/jobs')
  return response.data.jobs
}

export async function getJob(jobId: string): Promise<Job> {
  const response = await api.get<Job>(`/api/jobs/${encodeURIComponent(jobId)}`)
  return response.data
}

export async function cancelJob(jobId: string): Promise<{ success: boolean }> {
  const response = await api.delete<{ success: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}`)
  return response.data
}

// ============ Artistas, álbumes, radio y letras ============

export interface AlbumSummary {
  albumId: string
  title: string
  year?: string | null
  thumbnail: string | null
  type?: string | null
}

export interface ArtistDetail {
  artistId: string
  name: string
  description: string | null
  thumbnail: string | null
  songs: Song[]
  albums: AlbumSummary[]
  singles: AlbumSummary[]
}

export interface AlbumDetail {
  albumId: string
  title: string
  artist: string
  artists?: ArtistRef[]
  year?: string | null
  thumbnail: string | null
  description?: string | null
  trackCount: number
  tracks: Song[]
}

export interface LyricsLine {
  text: string
  start_ms: number
  end_ms: number
}

export interface Lyrics {
  lyrics: string | null
  source: string | null
  synced: LyricsLine[] | null
}

export async function getArtist(channelId: string): Promise<ArtistDetail> {
  const response = await api.get<ArtistDetail>(`/api/artist/${encodeURIComponent(channelId)}`)
  return response.data
}

export async function getAlbum(browseId: string): Promise<AlbumDetail> {
  const response = await api.get<AlbumDetail>(`/api/album/${encodeURIComponent(browseId)}`)
  return response.data
}

export async function getRadio(videoId: string): Promise<Song[]> {
  const response = await api.get<{ tracks: Song[] }>(`/api/radio/${encodeURIComponent(videoId)}`)
  return response.data.tracks
}

/** Devuelve null si la canción no tiene letra (404). */
export async function getLyrics(videoId: string): Promise<Lyrics | null> {
  try {
    const response = await api.get<Lyrics>(`/api/lyrics/${encodeURIComponent(videoId)}`)
    return response.data
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404) return null
    throw e
  }
}

// ============ Archivos Locales ============

export interface LocalTrack {
  /** videoId de YouTube si se conoce (pistas descargadas por la app). */
  videoId?: string | null
  filename: string
  title: string
  size: number
  sizeFormatted: string
  path: string
  extension: string
}

export interface LocalPlaylist {
  name: string
  /** Nombre de la carpeta en el servidor (no es una ruta absoluta). */
  folder: string
  trackCount: number
  totalSize: number
  totalSizeFormatted: string
}

export interface LocalPlaylistDetail {
  name: string
  folder: string
  tracks: LocalTrack[]
  trackCount: number
  totalSize: number
  totalSizeFormatted: string
}

export async function getLocalPlaylists(): Promise<LocalPlaylist[]> {
  const response = await api.get<{ playlists: LocalPlaylist[] }>('/api/local/playlists')
  return response.data.playlists
}

export async function getLocalPlaylistDetail(playlistName: string): Promise<LocalPlaylistDetail> {
  const response = await api.get<LocalPlaylistDetail>(`/api/local/playlist/${encodeURIComponent(playlistName)}`)
  return response.data
}

export function getLocalStreamUrl(playlistName: string, filename: string): string {
  return buildBackendUrl(`/api/local/stream/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`)
}

export function getLocalDownloadUrl(playlistName: string, filename: string): string {
  return buildBackendUrl(`/api/local/download/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`)
}

export function getLocalZipUrl(playlistName: string): string {
  return buildBackendUrl(`/api/local/download-zip/${encodeURIComponent(playlistName)}`)
}

export async function deleteLocalPlaylist(playlistName: string): Promise<{ success: boolean; message: string }> {
  const response = await api.delete(`/api/local/playlist/${encodeURIComponent(playlistName)}`)
  return response.data
}

export async function deleteLocalFile(playlistName: string, filename: string): Promise<{ success: boolean; message: string }> {
  const response = await api.delete(`/api/local/playlist/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`)
  return response.data
}

// ============ Gestión de Playlists de YouTube ============

export interface CreatePlaylistResponse {
  success: boolean
  message: string
  playlist: {
    playlistId: string
    title: string
    description: string
    privacy: string
  }
}

export async function createPlaylist(
  title: string,
  description: string = '',
  privacy: 'PRIVATE' | 'PUBLIC' | 'UNLISTED' = 'PRIVATE'
): Promise<CreatePlaylistResponse> {
  const response = await api.post<CreatePlaylistResponse>('/api/library/playlist', {
    title,
    description,
    privacy,
  })
  return response.data
}

export async function addSongToPlaylist(
  playlistId: string,
  videoId: string
): Promise<{ success: boolean; message: string }> {
  const response = await api.post(`/api/library/playlist/${encodeURIComponent(playlistId)}/add`, {
    videoId,
  })
  return response.data
}

export async function deletePlaylist(playlistId: string): Promise<{ success: boolean; message: string }> {
  const response = await api.delete(`/api/library/playlist/${encodeURIComponent(playlistId)}`)
  return response.data
}

// ============ Podcasts y Canales ============

export interface LibraryPodcast {
  podcastId: string
  title: string
  author: string
  thumbnail: string | null
  type: string
}

export interface LibraryChannel {
  channelId: string
  title: string
  thumbnail: string | null
  type: string
}

export interface ChannelInfo {
  channelId: string
  title: string
  description: string
  thumbnail: string | null
  episodeCount: number
}

export interface ChannelEpisodesResponse {
  episodes: Song[]
  continuation: string | null
  hasMore: boolean
}

export async function getLibraryPodcasts(limit: number = 100): Promise<LibraryPodcast[]> {
  const response = await api.get<{ podcasts: LibraryPodcast[] }>('/api/podcasts/library', {
    params: { limit },
  })
  return response.data.podcasts
}

export async function getLibraryChannels(limit: number = 100): Promise<LibraryChannel[]> {
  const response = await api.get<{ channels: LibraryChannel[] }>('/api/podcasts/channels', {
    params: { limit },
  })
  return response.data.channels
}

export async function getChannelInfo(channelId: string): Promise<ChannelInfo> {
  const response = await api.get<ChannelInfo>(`/api/podcasts/channel/${encodeURIComponent(channelId)}`)
  return response.data
}

export async function getChannelEpisodes(
  channelId: string,
  continuation?: string
): Promise<ChannelEpisodesResponse> {
  const response = await api.get<ChannelEpisodesResponse>(
    `/api/podcasts/channel/${encodeURIComponent(channelId)}/episodes`,
    { params: continuation ? { continuation } : {} }
  )
  return response.data
}

// ============ Cache ============

export interface CacheSettings {
  retention_days: number
  enabled: boolean
  max_size_mb?: number
}

export interface CacheStats {
  file_count: number
  total_size: number
  total_size_formatted: string
  settings: CacheSettings
}

export async function getCacheSettings(): Promise<CacheSettings> {
  const response = await api.get<CacheSettings>('/api/cache/settings')
  return response.data
}

export async function saveCacheSettings(settings: CacheSettings): Promise<{ success: boolean; settings: CacheSettings }> {
  const response = await api.post('/api/cache/settings', settings)
  return response.data
}

export async function getCacheStats(): Promise<CacheStats> {
  const response = await api.get<CacheStats>('/api/cache/stats')
  return response.data
}

export async function cleanupCache(): Promise<{ success: boolean; deleted: number; freed_formatted: string }> {
  const response = await api.post('/api/cache/cleanup')
  return response.data
}

export async function clearCache(): Promise<{ success: boolean; deleted: number; freed_formatted: string }> {
  const response = await api.delete('/api/cache/clear')
  return response.data
}

// ============ Audio sin conexión (PWA) ============

export const OFFLINE_AUDIO_CACHE = 'offline-audio'

export function isOfflineSupported(): boolean {
  return typeof caches !== 'undefined' && 'serviceWorker' in navigator
}

function localStreamPath(playlistName: string, filename: string): string {
  return `/api/local/stream/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`
}

/** Guarda una pista local en la cache del service worker para escucharla sin conexión. */
export async function saveLocalTrackOffline(playlistName: string, filename: string): Promise<void> {
  const url = getLocalStreamUrl(playlistName, filename)
  const cache = await caches.open(OFFLINE_AUDIO_CACHE)
  const response = await fetch(url, { mode: 'cors' })
  if (response.status !== 200) {
    throw new Error(`HTTP ${response.status}`)
  }
  await cache.put(url, response)
}

export async function removeLocalTrackOffline(playlistName: string, filename: string): Promise<void> {
  const cache = await caches.open(OFFLINE_AUDIO_CACHE)
  await cache.delete(getLocalStreamUrl(playlistName, filename), { ignoreSearch: true, ignoreVary: true })
}

/** Nombres de fichero de la playlist que están guardados sin conexión. */
export async function getOfflineTracks(playlistName: string): Promise<Set<string>> {
  const result = new Set<string>()
  if (typeof caches === 'undefined') return result
  const cache = await caches.open(OFFLINE_AUDIO_CACHE)
  const keys = await cache.keys()
  const prefix = localStreamPath(playlistName, '')
  for (const req of keys) {
    const path = new URL(req.url).pathname
    const idx = path.indexOf(prefix)
    if (idx >= 0) {
      result.add(decodeURIComponent(path.slice(idx + prefix.length)))
    }
  }
  return result
}
