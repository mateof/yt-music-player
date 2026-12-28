import axios, { AxiosInstance } from 'axios'
import { formatBytes as fmtBytes, timeAgo as fmtTimeAgo } from '../i18n/format'
import i18n from '../i18n'
import { previewQuery } from '../features/preview/preview'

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

/** Instancia axios actual (cambia al guardar otra URL o token). */
export function getApi(): AxiosInstance {
  return api
}

/** Cliente para otro servidor sin token (p. ej. invitados de una fiesta). */
export function createPublicClient(baseURL: string, headers: Record<string, string> = {}): AxiosInstance {
  return axios.create({ baseURL: normalizeUrl(baseURL), headers, timeout: 15000 })
}

export function normalizeBackendUrl(url: string): string {
  return normalizeUrl(url)
}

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
  void refreshMediaToken()
}

// ---- Token de medios (servidor 1.4.0) ----
// Las URL de <audio>, carátulas y descargas llevan la credencial en la query (el navegador no
// manda cabeceras ahí) y acaban en logs e historial. En vez de la clave de verdad se usa un token
// que caduca a las 24 h y solo sirve para leer audio. Con un servidor antiguo se usa la clave.
const MEDIA_PATHS = ['/api/stream/', '/api/preview/', '/api/video/', '/api/download/', '/api/local/stream/', '/api/local/download/', '/api/local/download-zip/', '/api/local/cover/', '/api/admin/backups/']

/** Rutas que se abren con un enlace (<audio>, <img>, descargas): llevan el token de medios, no el de verdad. */
function isMediaPath(path: string): boolean {
  // Servidor 1.4.23+: también la lista M3U de una carpeta (no el resto de /api/local/playlists)
  if (path.startsWith('/api/local/playlists/')) return path.split('?')[0].endsWith('/m3u')
  return MEDIA_PATHS.some((p) => path.startsWith(p))
}
const MEDIA_MARGIN_S = 2 * 3600
let media: { owner: string; token: string; exp: number } | null = null
let mediaPending: Promise<void> | null = null
let mediaUnsupported = ''

function mediaOwner(): string {
  return `${normalizeUrl(getBackendUrl())}|${getApiToken().length}|${getApiToken().slice(-4)}`
}

/** Pide (o renueva) el token de medios en segundo plano. */
export function refreshMediaToken(): Promise<void> {
  const owner = mediaOwner()
  if (!getApiToken() || mediaUnsupported === owner) return Promise.resolve()
  if (media && media.owner === owner && media.exp - Date.now() / 1000 > MEDIA_MARGIN_S) return Promise.resolve()
  if (mediaPending) return mediaPending
  mediaPending = getApi()
    .post<{ token: string; expires_at: number }>('/api/me/media-token', null, { timeout: 10_000 })
    .then((r) => {
      if (mediaOwner() === owner) media = { owner, token: r.data.token, exp: r.data.expires_at }
    })
    .catch((e: unknown) => {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined
      if (status === 404 || status === 405) mediaUnsupported = owner // servidor anterior a 1.4.0
    })
    .finally(() => {
      mediaPending = null
    })
  return mediaPending
}

function mediaTokenFor(path: string): string | null {
  if (!isMediaPath(path)) return null
  const owner = mediaOwner()
  const fresh = media && media.owner === owner && media.exp - Date.now() / 1000 > 60
  if (!media || media.owner !== owner || media.exp - Date.now() / 1000 < MEDIA_MARGIN_S) void refreshMediaToken()
  return fresh && media ? media.token : null
}

/** URL absoluta al backend con credencial si hay token (para <audio>, enlaces de descarga y ZIP). */
export function buildBackendUrl(path: string): string {
  const url = `${normalizeUrl(getBackendUrl())}${path}`
  const token = getApiToken()
  if (!token) return url
  const sep = url.includes('?') ? '&' : '?'
  const credential = mediaTokenFor(path) ?? token
  return `${url}${sep}api_key=${encodeURIComponent(credential)}`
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
  multi_user?: boolean
  /** v1.3.0+: funciones activas en el servidor. Si falta, el servidor es antiguo. */
  features?: string[]
  /** v1.4.22: registro de cuentas: solo con invitación u abierto (null: servidor de un solo usuario) */
  registration?: RegistrationMode | null
}

/** Funciones opcionales del servidor que anuncia /api/health (contrato v1.3.0). */
export type Feature = 'connect' | 'party' | 'import' | 'feeds' | 'recognize' | 'stats' | 'status' | 'backups' | 'passkeys' | 'activity' | 'versions'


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
          return { ok: false, message: i18n.t('common:connection.badToken') }
        }
        throw e
      }
    }
    return { ok: true, message: health ? i18n.t('common:connection.okVersion', { version: health.version }) : i18n.t('common:connection.ok') }
  } catch {
    return { ok: false, message: i18n.t('common:errors.network') }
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
  /** Episodios (servidor 1.3.6): fecha de publicación ISO, visualizaciones y su texto original */
  publishedAt?: string | null
  views?: number | null
  viewsText?: string | null
}

export interface Podcast {
  podcastId: string
  title: string
  author: string
  /** Servidor 1.4.7: canal del autor, para abrirlo */
  authorId?: string | null
  description: string
  thumbnail: string | null
  episodes: Song[]
  type: string
  /** Servidor 1.3.8: el resto de episodios se pide por páginas con getPodcastEpisodes */
  continuation?: string | null
  hasMore?: boolean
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
  /** Hay credenciales guardadas pero YouTube las rechaza (cookies caducadas). */
  expired?: boolean
  last_check?: string | null
  /** El servidor conserva las últimas credenciales y se pueden restaurar. */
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
  /** Puede faltar: YouTube no siempre lo da */
  trackCount?: number | null
  /** false: playlist de otro guardada en la biblioteca (no se edita ni se le añaden canciones). Servidor 1.4.26 */
  owned?: boolean
  /** Autor de las playlists guardadas de otros */
  author?: string | null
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

export async function getPodcastEpisodes(podcastId: string, continuation: string): Promise<ChannelEpisodesResponse> {
  const response = await api.get<ChannelEpisodesResponse>(`/api/podcast/${encodeURIComponent(podcastId)}/episodes`, {
    params: { continuation },
    timeout: 120_000, // la primera vez se baja la lista completa (miles de episodios en algunos)
  })
  return response.data
}

export async function getStreamInfo(videoId: string): Promise<StreamInfo> {
  const response = await api.get<StreamInfo>(`/api/stream-info/${encodeURIComponent(videoId)}`)
  return response.data
}

let opusSupport: boolean | null = null

/** Si este navegador reproduce Opus en WebM (Safari antiguo no). */
export function canPlayOpus(): boolean {
  if (opusSupport === null) {
    try {
      opusSupport = document.createElement('audio').canPlayType('audio/webm; codecs="opus"') !== ''
    } catch {
      opusSupport = true
    }
  }
  return opusSupport
}

/** Servidor 1.4.14: si el servidor reproduce en Opus y aquí no se puede, se pide AAC (m4a). */
const compatQuery = () => (canPlayOpus() ? '' : '?compat=m4a')

export function getStreamUrl(videoId: string): string {
  return buildBackendUrl(`/api/stream/${encodeURIComponent(videoId)}${compatQuery()}`)
}

/** Muestra corta de la canción (servidor ≥ 1.4.19): la de Deezer si la tiene o 20 s recortados. */
export function getPreviewUrl(song: Pick<Song, 'videoId' | 'title' | 'artist' | 'durationSeconds'>): string {
  return buildBackendUrl(`/api/preview/${encodeURIComponent(song.videoId)}?${previewQuery(song)}`)
}

/**
 * Pide al servidor que prepare (descargue a caché) una canción por adelantado.
 * YouTube puede imponer una espera de hasta ~30 s antes de servir audio nuevo; así la
 * siguiente canción de la cola arranca al instante. Fire-and-forget: ignora errores.
 */
export function prefetchSong(videoId: string): void {
  api.post(`/api/prefetch/${encodeURIComponent(videoId)}`).catch(() => undefined)
}

export function getDownloadUrl(videoId: string, media: MediaKind = 'audio'): string {
  return buildBackendUrl(`/api/download/${encodeURIComponent(videoId)}${media === 'video' ? '?media=video' : ''}`)
}

/** Qué se descarga: solo el audio o el vídeo con su audio (servidor 1.4.9). */
export type MediaKind = 'audio' | 'video'

/** Servidor 1.4.9: pista de vídeo (sin audio) para verla mientras suena el audio. */
export function getVideoUrl(videoId: string): string {
  return buildBackendUrl(`/api/video/${encodeURIComponent(videoId)}`)
}

export async function getVideoInfo(videoId: string): Promise<{ hasVideo: boolean; width?: number | null; height?: number | null }> {
  return (await api.get(`/api/video/${encodeURIComponent(videoId)}/info`, { timeout: 30000 })).data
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

// ============ Biblioteca (requiere autenticación) ============

/** Ids de las playlists propias que ya contienen la canción (servidor ≥ 1.4.18). */
/** Playlist en la que se puede guardar una canción, según el diálogo de YouTube (sin portada ni número). */
export interface PlaylistOption {
  playlistId: string
  title: string
  privacy?: string | null
}

/**
 * En qué playlists está ya la canción y en cuáles se puede guardar (una sola petición a YouTube).
 * `playlists` falta con servidores anteriores a la 1.4.21.
 */
export async function getPlaylistsContaining(videoId: string): Promise<{ playlistIds: string[]; playlists?: PlaylistOption[] }> {
  const response = await api.get<{ playlistIds: string[]; playlists?: PlaylistOption[] }>(`/api/library/playlists/containing/${encodeURIComponent(videoId)}`)
  return { playlistIds: response.data.playlistIds ?? [], playlists: response.data.playlists }
}

/** Mejor usar features/playlists/libraryPlaylists, que las guarda. `fresh`: que el servidor no use su copia. */
export async function getLibraryPlaylists(fresh = false): Promise<Playlist[]> {
  const response = await api.get<{ playlists: Playlist[] }>('/api/library/playlists', { params: fresh ? { fresh: true } : {} })
  return response.data.playlists
}

/**
 * Cambios en las playlists propias: `changed` (creada, editada, borrada: hay que volver a pedir la
 * lista) y `count` ({playlistId, delta}: se ha añadido o quitado una canción).
 */
export const playlistEvents = new EventTarget()
const playlistsChanged = () => playlistEvents.dispatchEvent(new Event('changed'))
const playlistCount = (playlistId: string, delta: number) =>
  playlistEvents.dispatchEvent(new CustomEvent('count', { detail: { playlistId, delta } }))

/**
 * Playlists que YouTube Music deja guardar en la biblioteca: no los mixes y radios (RD…, salvo las
 * oficiales RDCLAK…) ni las especiales (Me gusta, episodios, Ver más tarde).
 */
export function canSavePlaylist(playlistId: string): boolean {
  if (!playlistId || ['LM', 'SE', 'LL', 'WL'].includes(playlistId)) return false
  return playlistId.startsWith('RDCLAK') || !playlistId.startsWith('RD')
}

/** Guardar en la biblioteca (o quitar) una playlist de otro, como en YouTube Music. Servidor 1.4.26 */
export async function setPlaylistSaved(playlistId: string, saved: boolean): Promise<void> {
  const url = `/api/library/playlist/${encodeURIComponent(playlistId)}/library`
  await (saved ? api.put(url) : api.delete(url))
  playlistsChanged()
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
  playlistCount(playlistId, -1)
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
  user?: string | null
  source?: { type: 'manual' | 'schedule'; schedule_id?: string | null } | null
  /** Servidor 1.4.9 */
  media?: MediaKind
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
  tracks: Array<{ videoId: string; title: string; artist?: string }>,
  media: MediaKind = 'audio',
): Promise<JobCreatedResponse> {
  const response = await api.post<JobCreatedResponse>('/api/library/download-playlist', {
    playlist_name: playlistName,
    tracks,
    ...(media === 'video' ? { media } : {}),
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
  /** Playlist con todas las canciones del artista («Ver todo») */
  songsPlaylistId?: string | null
  /** Hay más álbumes/sencillos que los de la ficha (servidor 1.4.10) */
  albumsMore?: boolean
  singlesMore?: boolean
}

export type ArtistReleaseKind = 'albums' | 'singles'

/** Todos los álbumes o sencillos y EP del artista (servidor 1.4.10). */
export async function getArtistReleases(channelId: string, kind: ArtistReleaseKind): Promise<AlbumSummary[]> {
  const response = await api.get<{ results: AlbumSummary[] }>(`/api/artist/${encodeURIComponent(channelId)}/${kind}`)
  return response.data.results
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
  artist?: string | null
  album?: string | null
  tagTitle?: string | null
  durationSeconds?: number | null
  hasCover?: boolean
  loudnessDb?: number | null
}

export interface LocalPlaylist {
  name: string
  /** Nombre de la carpeta en el servidor (no es una ruta absoluta). */
  folder: string
  trackCount: number
  totalSize: number
  totalSizeFormatted: string
  /** Ruta relativa a /api/local/cover/... de la primera pista con carátula. */
  cover?: string | null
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

/** Servidor 1.4.13: formato y calidad del audio tal como se sirve. */
export interface AudioQuality {
  /** cache: caché del servidor · youtube: reenviado desde YouTube · local: descargas del servidor */
  source: 'cache' | 'youtube' | 'local'
  container: string | null
  codec: string | null
  bitrateKbps: number | null
  sampleRate: number | null
  channels: number | null
  /** Solo en formatos sin pérdida (FLAC, ALAC, PCM) */
  bitsPerSample: number | null
  sizeBytes: number | null
  /** Formato de YouTube (itag), si se conoce */
  formatId?: string | null
}

export async function getStreamQuality(videoId: string): Promise<AudioQuality> {
  return (await api.get<AudioQuality>(`/api/stream/${encodeURIComponent(videoId)}/quality${compatQuery()}`)).data
}

export async function getLocalQuality(playlistName: string, filename: string): Promise<AudioQuality> {
  return (await api.get<AudioQuality>(`/api/local/quality/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`)).data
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

export type Privacy = 'PRIVATE' | 'PUBLIC' | 'UNLISTED'

export async function createPlaylist(
  title: string,
  description: string = '',
  privacy: Privacy = 'PRIVATE',
  videoIds?: string[]
): Promise<CreatePlaylistResponse> {
  const response = await api.post<CreatePlaylistResponse>('/api/library/playlist', {
    title,
    description,
    privacy,
    ...(videoIds && videoIds.length ? { videoIds } : {}),
  })
  playlistsChanged()
  return response.data
}

export async function editPlaylist(
  playlistId: string,
  changes: { title?: string; description?: string; privacy?: Privacy }
): Promise<{ success: boolean }> {
  const response = await api.patch(`/api/library/playlist/${encodeURIComponent(playlistId)}`, changes)
  playlistsChanged()
  return response.data
}

/** Mueve una canción antes de otra (sin `beforeSetVideoId` = al final). */
export async function movePlaylistItem(playlistId: string, setVideoId: string, beforeSetVideoId?: string | null): Promise<{ success: boolean }> {
  const response = await api.post(`/api/library/playlist/${encodeURIComponent(playlistId)}/move`, {
    setVideoId,
    ...(beforeSetVideoId ? { beforeSetVideoId } : {}),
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
  playlistCount(playlistId, 1)
  return response.data
}

export async function deletePlaylist(playlistId: string): Promise<{ success: boolean; message: string }> {
  const response = await api.delete(`/api/library/playlist/${encodeURIComponent(playlistId)}`)
  playlistsChanged()
  return response.data
}

// ============ Podcasts y Canales ============

export interface LibraryPodcast {
  podcastId: string
  title: string
  author: string
  /** Servidor 1.4.8: canal del autor */
  authorId?: string | null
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
  /** Servidor 1.4.7: es un canal de artista (se abre su página de artista) */
  isArtist?: boolean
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
  if (typeof caches === 'undefined') return false
  // La app Android no tiene service worker: el reproductor lee la caché directamente
  // (ver src/features/offline/nativeOffline.ts)
  if (document.documentElement.dataset.native) return true
  return 'serviceWorker' in navigator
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

// ============ Utilidades de imagen ============

/** Pide a Google/YouTube una versión más grande de la miniatura. */
export function hiResThumb(url: string | null | undefined, size = 544): string | null {
  if (!url) return null
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`).replace(/=s\d+/, `=s${size}`)
  }
  const m = url.match(/i\.ytimg\.com\/vi\/([^/]+)\//)
  if (m) return `https://i.ytimg.com/vi/${m[1]}/${size > 400 ? 'hqdefault' : 'mqdefault'}.jpg`
  return url
}

export function getErrorMessage(e: unknown, fallback: string = i18n.t('common:errors.generic')): string {
  if (axios.isAxiosError(e)) {
    const detail = (e.response?.data as { detail?: unknown } | undefined)?.detail
    // Token de acceso que falta o no vale: un mensaje que diga dónde ponerlo (y en el idioma de la app)
    if (e.response?.status === 401 && typeof detail === 'string' && /api key/i.test(detail)) {
      return i18n.t(getApiToken() ? 'common:errors.unauthorized' : 'common:errors.tokenMissing')
    }
    if (typeof detail === 'string') return detail
    if (detail && typeof detail === 'object' && typeof (detail as { message?: unknown }).message === 'string') return (detail as { message: string }).message
    if (e.response?.status === 401) return i18n.t('common:errors.unauthorized')
    if (e.response?.status === 403) return i18n.t('common:errors.forbidden')
    if (!e.response) return i18n.t('common:errors.network')
  }
  return e instanceof Error && e.message ? e.message : fallback
}

// ============ Usuario actual y multiusuario (18) ============

export interface Me {
  id: string
  name: string
  is_admin: boolean
  auth_mode: 'open' | 'token'
  has_ytmusic?: boolean
}

export interface AppUser {
  id: string
  name: string
  is_admin: boolean
  created_at: string
  last_seen: string | null
  /** El admin de API_TOKEN (no se puede borrar) */
  builtin?: boolean
  /** v1.4.22: invitación con la que se registró */
  invite_id?: string | null
  /** v1.4.22: lo descargado al servidor (hoy / este mes) */
  usage?: LimitUsage
  /** v1.4.22: límites que tiene (null: administradores, sin límites) y los cambiados solo para él */
  limits?: UserLimits | null
  limit_overrides?: Partial<UserLimits>
}

/** Límites de descargas al servidor (0 = sin límite). */
export interface UserLimits {
  active_jobs: number
  tracks_day: number
  gb_month: number
}

export interface LimitUsage {
  tracks_day: number
  bytes_month: number
}

export type RegistrationMode = 'invite' | 'open'

export interface UsersOverview {
  users: AppUser[]
  multi_user_available: boolean
  registration?: RegistrationMode
  limit_defaults?: UserLimits
}

export async function getMe(): Promise<Me> {
  return (await api.get<Me>('/api/me')).data
}

export async function getUsers(): Promise<AppUser[]> {
  return (await getUsersOverview()).users
}

export async function getUsersOverview(): Promise<UsersOverview> {
  return (await api.get<UsersOverview>('/api/users')).data
}

export async function saveLimitDefaults(limits: Partial<UserLimits>): Promise<UserLimits> {
  return (await api.put<UserLimits>('/api/limits', limits)).data
}

/** `null` en un campo: vuelve al valor por defecto. */
export async function saveUserLimits(userId: string, limits: Partial<Record<keyof UserLimits, number | null>>): Promise<void> {
  await api.put(`/api/users/${encodeURIComponent(userId)}/limits`, limits)
}

export async function getMyLimits(): Promise<{ limits: UserLimits | null; usage: LimitUsage }> {
  return (await api.get('/api/me/limits')).data
}

// ---------- Registro e invitaciones (1.4.22) ----------

export interface Invite {
  id: string
  note: string | null
  createdAt: string
  expiresAt: string
  /** 0 = sin límite */
  maxUses: number
  uses: number
  revoked: boolean
  valid: boolean
  /** Usuarios que se registraron con ella */
  users: string[]
}

export async function getInvites(): Promise<{ invites: Invite[]; mode: RegistrationMode; available: boolean }> {
  return (await api.get('/api/invites')).data
}

/** El código solo se devuelve aquí: con él se arma el enlace (ver inviteUrl). */
export async function createInvite(body: { note?: string; days: number; max_uses: number }): Promise<{ invite: Invite; code: string }> {
  return (await api.post('/api/invites', body)).data
}

export async function revokeInvite(id: string): Promise<void> {
  await api.post(`/api/invites/${encodeURIComponent(id)}/revoke`)
}

export async function deleteInvite(id: string): Promise<void> {
  await api.delete(`/api/invites/${encodeURIComponent(id)}`)
}

export async function setRegistrationMode(mode: RegistrationMode): Promise<void> {
  await api.put('/api/settings/registration', { mode })
}

export interface RegistrationInfo {
  available: boolean
  mode: RegistrationMode
  invite: { note: string | null; expiresAt: string } | null
  inviteValid: boolean
}

/** Pantalla de registro: se habla con `server` (aún no es el servidor configurado). */
export async function getRegistrationInfo(server: string, invite?: string | null): Promise<RegistrationInfo> {
  return (await axios.get<RegistrationInfo>(`${normalizeUrl(server)}/api/register`, { params: invite ? { invite } : {}, timeout: 15000 })).data
}

export async function registerAccount(server: string, name: string, invite?: string | null): Promise<{ user: AppUser; token: string }> {
  return (await axios.post(`${normalizeUrl(server)}/api/register`, { name, ...(invite ? { invite } : {}) }, { timeout: 20000 })).data
}

// ---------- Premium propio (1.4.22) ----------

export interface MyPremium {
  /** El administrador permite usar el Premium propio */
  allowed: boolean
  /** Lo he activado */
  use: boolean
  /** Mi cuenta conectada tiene Premium (comprobado como mucho una vez al día) */
  available: boolean
  checkedAt?: number | null
  error?: string | null
  /** El administrador comparte el suyo con todos */
  shared: boolean
  /** Ahora se usa el mío */
  active: boolean
}

export async function getMyPremium(refresh = false): Promise<MyPremium> {
  return (await api.get<MyPremium>('/api/me/premium', { params: refresh ? { refresh: true } : {} })).data
}

export async function setMyPremium(use: boolean): Promise<MyPremium> {
  return (await api.put<MyPremium>('/api/me/premium', { use })).data
}

export async function createUser(name: string, isAdmin = false): Promise<{ user: AppUser; token: string }> {
  return (await api.post('/api/users', { name, is_admin: isAdmin })).data
}

export async function regenerateUserToken(id: string): Promise<{ token: string }> {
  return (await api.post(`/api/users/${encodeURIComponent(id)}/token`)).data
}

export async function deleteUser(id: string): Promise<void> {
  await api.delete(`/api/users/${encodeURIComponent(id)}`)
}

// ============ Cookies de YouTube Music (3) ============

export async function restoreAuth(): Promise<AuthResponse> {
  return (await api.post<AuthResponse>('/api/auth/restore')).data
}

export async function checkAuthNow(): Promise<AuthStatus> {
  return (await api.post<AuthStatus>('/api/auth/check')).data
}

// ============ Programaciones y notificaciones (2) ============

export interface Schedule {
  id: string
  type: 'playlist' | 'podcast'
  source_id: string
  name: string
  interval_hours: number
  enabled: boolean
  max_episodes: number
  /** Servidor 1.4.9: solo audio o vídeo con audio */
  media?: MediaKind
  last_run: string | null
  next_run: string | null
  last_job_id: string | null
  last_result: string | null
}

export type ScheduleInput = Pick<Schedule, 'type' | 'source_id' | 'name' | 'interval_hours'> & Partial<Pick<Schedule, 'enabled' | 'max_episodes' | 'media'>>

export async function getSchedules(): Promise<Schedule[]> {
  return (await api.get<{ schedules: Schedule[] }>('/api/schedules')).data.schedules
}

export async function createSchedule(input: ScheduleInput): Promise<Schedule> {
  return (await api.post<Schedule>('/api/schedules', input)).data
}

export async function updateSchedule(id: string, changes: Partial<ScheduleInput>): Promise<Schedule> {
  return (await api.patch<Schedule>(`/api/schedules/${encodeURIComponent(id)}`, changes)).data
}

export async function deleteSchedule(id: string): Promise<void> {
  await api.delete(`/api/schedules/${encodeURIComponent(id)}`)
}

export async function runSchedule(id: string): Promise<{ job_id: string }> {
  return (await api.post(`/api/schedules/${encodeURIComponent(id)}/run`)).data
}

export interface NotificationSettings {
  ntfy_url: string
  ntfy_topic: string
  telegram_chat_id: string
  telegram_configured: boolean
  on_job_finished: boolean
  on_cookies_expired: boolean
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  return (await api.get<NotificationSettings>('/api/settings/notifications')).data
}

export async function saveNotificationSettings(s: Partial<NotificationSettings> & { telegram_bot_token?: string }): Promise<NotificationSettings> {
  return (await api.put<NotificationSettings>('/api/settings/notifications', s)).data
}

export async function testNotifications(): Promise<{ success: boolean; message: string }> {
  return (await api.post('/api/settings/notifications/test')).data
}

export interface ServerSettings {
  sponsorblock_downloads: boolean
  default_country: string
  /** v1.3.0 (feeds): escribir <carpeta>.m3u8 al terminar cada descarga */
  write_m3u?: boolean
  /** v1.4.3: formato de las descargas (al servidor y al dispositivo) */
  download_format?: DownloadFormat
  /** kbps; null en los formatos que se guardan tal cual (m4a, opus) */
  download_bitrate?: number | null
  /** Canciones que se descargan a la vez en el servidor (1-4) */
  parallel_downloads?: number
  /** v1.4.9: altura máxima de las descargas en vídeo */
  download_video_height?: number
  /** v1.4.14: formato del audio que suena (m4a/AAC u Opus, el original de YouTube) */
  stream_format?: StreamFormat
  /** Audio en alta calidad con la cuenta Premium de `stream_premium_user` */
  stream_premium?: boolean
  stream_premium_user?: string | null
  /** v1.4.22: cada usuario puede usar su propia cuenta Premium (si la tiene y lo elige) */
  premium_own?: boolean
}

export type StreamFormat = 'm4a' | 'opus'

/** Servidor 1.4.14 (administradores): si la cuenta de YouTube Music conectada tiene Premium. */
export interface PremiumStatus {
  available: boolean
  checkedAt: number
  error: string | null
  /** El servidor ya pide el audio con una cuenta Premium */
  enabled: boolean
  /** …y es la de este usuario */
  mine: boolean
}

export async function getPremiumStatus(refresh = false): Promise<PremiumStatus> {
  return (await api.get<PremiumStatus>('/api/settings/premium', { params: refresh ? { refresh: true } : {} })).data
}

export type DownloadFormat = 'mp3' | 'aac' | 'm4a' | 'opus'

/** Bitrates de cada formato (vacío = sin recodificar). Igual que DOWNLOAD_FORMATS del servidor. */
export const DOWNLOAD_BITRATES: Record<DownloadFormat, number[]> = {
  mp3: [128, 160, 192, 256, 320],
  aac: [96, 128, 160, 192, 256],
  m4a: [],
  opus: [],
}

export async function getServerSettings(): Promise<ServerSettings> {
  return (await api.get<ServerSettings>('/api/settings/server')).data
}

export async function saveServerSettings(s: Partial<ServerSettings>): Promise<ServerSettings> {
  return (await api.put<ServerSettings>('/api/settings/server', s)).data
}

// ============ Reconocimiento: clave de AcoustID (servidor 1.3.2, administradores) ============

export interface RecognizeSettings {
  configured: boolean
  /** La clave viene de la variable ACOUSTID_API_KEY (no se puede cambiar desde aquí) */
  from_env: boolean
  /** Primeros caracteres de la clave guardada */
  key_hint: string | null
  chromaprint: boolean
  available: boolean
}

export async function getRecognizeSettings(): Promise<RecognizeSettings> {
  return (await api.get<RecognizeSettings>('/api/settings/recognize')).data
}

export async function saveRecognizeKey(apiKey: string): Promise<RecognizeSettings> {
  return (await api.put<RecognizeSettings>('/api/settings/recognize', { api_key: apiKey })).data
}

// ============ Subsonic (1) ============

export interface SubsonicInfo {
  enabled: boolean
  url_path: string
  server_url_hint?: string | null
  username: string
  /** Contraseña Subsonic propia del usuario (distinta del token de API). */
  password?: string | null
  uses_token_as_password: boolean
}

export async function getSubsonicInfo(): Promise<SubsonicInfo> {
  return (await api.get<SubsonicInfo>('/api/subsonic/info')).data
}

export async function regenerateSubsonicPassword(): Promise<string> {
  return (await api.post<{ password: string }>('/api/subsonic/password')).data.password
}

// ============ Normalización y SponsorBlock (5, 8) ============

const loudnessCache = new Map<string, number | null>()

export async function getLoudness(videoId: string): Promise<number | null> {
  if (loudnessCache.has(videoId)) return loudnessCache.get(videoId) ?? null
  try {
    const data = (await api.get<{ loudnessDb: number | null }>(`/api/song/${encodeURIComponent(videoId)}/loudness`, { timeout: 8000 })).data
    loudnessCache.set(videoId, data.loudnessDb ?? null)
    return data.loudnessDb ?? null
  } catch {
    return null
  }
}

export interface Segment {
  start: number
  end: number
  category: string
}

export async function getSegments(videoId: string): Promise<Segment[]> {
  try {
    return (await api.get<{ segments: Segment[] }>(`/api/segments/${encodeURIComponent(videoId)}`, { timeout: 8000 })).data.segments ?? []
  } catch {
    return []
  }
}

// ============ Explorar y listas de éxitos (11) ============

export interface Release {
  albumId: string
  title: string
  artist?: string | null
  artistId?: string | null
  thumbnail: string | null
  type?: string | null
  year?: string | null
}

export interface PlaylistSummary {
  playlistId: string
  title: string
  thumbnail: string | null
  author?: string | null
  description?: string | null
  itemCount?: string | number | null
}

export interface ArtistSummary {
  artistId: string
  name: string
  thumbnail: string | null
  subscribers?: string | null
  rank?: string | number | null
  trend?: string | null
}

export interface MoodCategory {
  title: string
  params: string
}

export interface ExploreData {
  newReleases: Release[]
  trending: Song[]
  trendingPlaylistId?: string | null
  moods: MoodCategory[]
  genres: MoodCategory[]
  newVideos: Song[]
}

export interface ChartsData {
  country: string
  countries: Array<{ code: string; name: string }>
  songs: Song[]
  videos: Song[]
  playlists: PlaylistSummary[]
  artists: ArtistSummary[]
}

export async function getExplore(): Promise<ExploreData> {
  return (await api.get<ExploreData>('/api/explore')).data
}

export type MoodSection =
  | { title: string; kind: 'songs'; items: Song[] }
  | { title: string; kind: 'playlists'; items: PlaylistSummary[] }
  | { title: string; kind: 'albums'; items: Release[] }
  | { title: string; kind: 'artists'; items: ArtistSummary[] }

/** Secciones de un estado de ánimo o género (servidores antiguos: solo playlists, en una sección). */
export async function getMoodPage(params: string): Promise<MoodSection[]> {
  const d = (await api.get<{ playlists: PlaylistSummary[]; sections?: MoodSection[] }>(`/api/explore/mood/${encodeURIComponent(params)}`)).data
  if (d.sections) return d.sections.filter((s) => s.items.length > 0)
  return d.playlists.length ? [{ title: '', kind: 'playlists', items: d.playlists }] : []
}

export interface SongStats {
  views: number | null
  publishedAt: string | null
  /** Servidor 1.4.5 (segunda versión): duración exacta */
  durationSeconds?: number | null
}

/** Servidor 1.4.5: reproducciones de la comunidad de varias canciones (máx. 100). */
export async function getSongStats(ids: string[]): Promise<Record<string, SongStats>> {
  return (await api.post<{ stats: Record<string, SongStats> }>('/api/songs/stats', { ids })).data.stats
}

/** Servidor 1.4.12: año de publicación de varias canciones (máx. 100; solo las que lo tienen). */
export async function getSongYears(ids: string[]): Promise<Record<string, string>> {
  return (await api.post<{ years: Record<string, string> }>('/api/songs/years', { ids })).data.years
}

export type CreditRole = 'performers' | 'writers' | 'producers' | 'source'

export interface SongCredits {
  year: string | null
  /** `role` null: sección que la app no conoce (se muestra con su título, en inglés) */
  sections: Array<{ role: CreditRole | null; label: string; names: string[] }>
}

/** Servidor 1.4.12: créditos de la canción (vacíos para vídeos). */
export async function getSongCredits(videoId: string): Promise<SongCredits> {
  return (await api.get<SongCredits>(`/api/song/${encodeURIComponent(videoId)}/credits`)).data
}

export type VersionKind = 'covers' | 'remixes' | 'live' | 'acoustic' | 'instrumental' | 'other'

export interface SongVersions {
  title: string
  groups: Array<{ kind: VersionKind; songs: Song[] }>
}

export async function getSongVersions(videoId: string): Promise<SongVersions> {
  return (await api.get<SongVersions>(`/api/song/${encodeURIComponent(videoId)}/versions`, { timeout: 30_000 })).data
}

/** Servidor 1.4.15: álbum de una canción que llegó sin él (charts, radios, vídeos…); null si no tiene. */
export async function getSongAlbum(videoId: string): Promise<AlbumRef | null> {
  return (await api.get<{ album: AlbumRef | null }>(`/api/song/${encodeURIComponent(videoId)}/album`)).data.album
}

export async function getCharts(country?: string): Promise<ChartsData> {
  return (await api.get<ChartsData>('/api/charts', { params: country ? { country } : {} })).data
}

/** Los ids de playlist de "browse" empiezan por VL; la API de playlists los quiere sin prefijo. */
export function normalizePlaylistId(id: string): string {
  return id.startsWith('VL') ? id.slice(2) : id
}

// ============ Búsqueda unificada (12) ============

export interface PodcastSummary {
  podcastId: string
  title: string
  author?: string | null
  thumbnail: string | null
}

export type SearchItem =
  | ({ resultType: 'song' | 'video' | 'episode' } & Song)
  | ({ resultType: 'album' } & Release)
  | ({ resultType: 'artist' } & ArtistSummary)
  | ({ resultType: 'playlist' } & PlaylistSummary)
  | ({ resultType: 'podcast' } & PodcastSummary)

export interface SearchAll {
  top: SearchItem | null
  songs: Song[]
  videos: Song[]
  albums: Release[]
  artists: ArtistSummary[]
  playlists: PlaylistSummary[]
  podcasts: PodcastSummary[]
  episodes: Song[]
  /** Servidor 1.4.7: canales de YouTube */
  channels: ChannelSummary[]
}

export interface ChannelSummary {
  channelId: string
  title: string
  handle: string | null
  thumbnail: string | null
}

export interface ChannelSubscription {
  channelId: string
  /** null = sin sesión de YouTube Music */
  subscribed: boolean | null
  subscribers: number | null
  canSubscribe: boolean
}

/** Servidor 1.4.7: ¿suscrito al canal o artista? */
export async function getChannelSubscription(channelId: string): Promise<ChannelSubscription> {
  return (await api.get<ChannelSubscription>(`/api/podcasts/channel/${encodeURIComponent(channelId)}/subscription`)).data
}

export async function setChannelSubscription(channelId: string, subscribed: boolean): Promise<void> {
  const url = `/api/podcasts/channel/${encodeURIComponent(channelId)}/subscription`
  await (subscribed ? api.put(url) : api.delete(url))
}

/** Servidor 1.4.8: ¿está el podcast en la biblioteca? (null = sin sesión de YouTube Music) */
export async function getPodcastSaved(podcastId: string): Promise<boolean | null> {
  return (await api.get<{ saved: boolean | null }>(`/api/podcasts/podcast/${encodeURIComponent(podcastId)}/library`)).data.saved
}

export async function setPodcastSaved(podcastId: string, saved: boolean): Promise<void> {
  const url = `/api/podcasts/podcast/${encodeURIComponent(podcastId)}/library`
  await (saved ? api.put(url) : api.delete(url))
}

export interface RelatedPodcast {
  podcastId: string
  title: string
  author: string | null
  authorId: string | null
  thumbnail: string | null
}

/** Servidor 1.4.8: podcasts y episodios relacionados con un podcast o canal */
export async function getShowRelated(showId: string, videoId?: string): Promise<{ podcasts: RelatedPodcast[]; episodes: Song[] }> {
  const params = videoId ? { videoId } : undefined
  return (await api.get<{ podcasts: RelatedPodcast[]; episodes: Song[] }>(`/api/podcasts/related/${encodeURIComponent(showId)}`, { params })).data
}

export async function searchAll(q: string, signal?: AbortSignal): Promise<SearchAll> {
  const d = (await api.get<SearchAll>('/api/search/all', { params: { q }, signal })).data
  return { ...d, channels: d.channels ?? [] }
}

export type SearchCategory = Exclude<keyof SearchAll, 'top'>

export interface SearchPage<K extends SearchCategory> {
  results: SearchAll[K]
  nextOffset: number | null
  hasMore: boolean
}

/** Una categoría de la búsqueda paginada de 20 en 20 (servidor 1.4.2). */
export async function searchCategory<K extends SearchCategory>(q: string, category: K, offset = 0): Promise<SearchPage<K>> {
  return (await api.get<SearchPage<K>>(`/api/search/category/${category}`, { params: { q, offset }, timeout: 30_000 })).data
}

export async function getSearchSuggestions(q: string, signal?: AbortSignal): Promise<string[]> {
  return (await api.get<{ suggestions: string[] }>('/api/search/suggestions', { params: { q }, signal })).data.suggestions
}

// ============ Historial de YouTube Music (13) ============

export async function getYtHistory(): Promise<Array<Song & { playedAt?: string }>> {
  return (await api.get<{ tracks: Array<Song & { playedAt?: string }> }>('/api/library/history')).data.tracks
}

// ============ Datos del usuario en el servidor (16) ============

export interface ServerPosition {
  position: number
  duration: number
  updated_at: string
}

export async function getServerPositions(): Promise<Record<string, ServerPosition>> {
  return (await api.get<{ positions: Record<string, ServerPosition> }>('/api/me/positions')).data.positions
}

export function putServerPosition(videoId: string, position: number, duration: number): void {
  api.put(`/api/me/positions/${encodeURIComponent(videoId)}`, { position, duration }).catch(() => undefined)
}

export function deleteServerPosition(videoId: string): void {
  api.delete(`/api/me/positions/${encodeURIComponent(videoId)}`).catch(() => undefined)
}

export interface HistoryEntry {
  videoId: string
  title: string
  artist: string
  album?: string | null
  thumbnail?: string | null
  durationSeconds?: number | null
  source?: 'remote' | 'local'
  played_at: string
}

export function postHistory(entry: Omit<HistoryEntry, 'played_at'>): void {
  api.post('/api/me/history', entry).catch(() => undefined)
}

export async function getHistory(limit = 50, offset = 0): Promise<{ items: HistoryEntry[]; total: number }> {
  return (await api.get('/api/me/history', { params: { limit, offset } })).data
}

export async function clearHistory(): Promise<void> {
  await api.delete('/api/me/history')
}

export interface RemoteState<T = unknown> {
  state: T | null
  updated_at: string | null
}

export async function getServerState<T>(): Promise<RemoteState<T>> {
  const data = (await api.get('/api/me/state')).data as Record<string, unknown>
  if (data && 'state' in data) return { state: (data.state ?? null) as T | null, updated_at: (data.updated_at as string) ?? null }
  return { state: (data as unknown as T) ?? null, updated_at: (data?.updated_at as string) ?? null }
}

export async function putServerState<T>(state: T): Promise<void> {
  await api.put('/api/me/state', state)
}

// ============ Scrobbling (17) ============

export interface ScrobblingSettings {
  listenbrainz: { enabled: boolean; configured: boolean }
  lastfm: { enabled: boolean; configured: boolean; username: string | null; available: boolean }
}

export async function getScrobbling(): Promise<ScrobblingSettings> {
  return (await api.get<ScrobblingSettings>('/api/me/scrobbling')).data
}

export async function saveScrobbling(s: { listenbrainz_token?: string; listenbrainz_enabled?: boolean; lastfm_enabled?: boolean }): Promise<ScrobblingSettings> {
  return (await api.put<ScrobblingSettings>('/api/me/scrobbling', s)).data
}

export async function getLastfmAuthUrl(callback: string): Promise<string> {
  return (await api.get<{ url: string }>('/api/me/scrobbling/lastfm/auth-url', { params: { callback } })).data.url
}

export async function createLastfmSession(token: string): Promise<{ success: boolean; username: string }> {
  return (await api.post('/api/me/scrobbling/lastfm/session', { token })).data
}

export async function disconnectLastfm(): Promise<void> {
  await api.delete('/api/me/scrobbling/lastfm')
}

export interface ScrobblePayload {
  videoId: string
  title: string
  artist: string
  album?: string | null
  durationSeconds?: number | null
  timestamp?: number
  type: 'nowplaying' | 'scrobble'
}

export function postScrobble(p: ScrobblePayload): void {
  api.post('/api/me/scrobble', p).catch(() => undefined)
}

// ============ Locales: carátulas (15) ============

export function getLocalCoverUrl(playlistName: string, filename: string): string {
  return buildBackendUrl(`/api/local/cover/${encodeURIComponent(playlistName)}/${encodeURIComponent(filename)}`)
}

/** Convierte una ruta relativa del backend en URL absoluta con token. */
export function resolveBackendPath(path: string | null | undefined): string | null {
  if (!path) return null
  if (/^https?:\/\//.test(path)) return path
  return buildBackendUrl(path.startsWith('/') ? path : `/${path}`)
}

// ============ Sin conexión: canciones remotas (10) ============

const OFFLINE_SONGS_KEY = 'yt-music-offline-songs'

export interface OfflineSong {
  song: Song
  savedAt: number
  size: number
}

export function getOfflineSongs(): OfflineSong[] {
  try {
    const v = JSON.parse(localStorage.getItem(OFFLINE_SONGS_KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function setOfflineSongs(list: OfflineSong[]): void {
  try {
    localStorage.setItem(OFFLINE_SONGS_KEY, JSON.stringify(list))
  } catch {
    // ignorar
  }
  window.dispatchEvent(new Event('offline-changed'))
}

export function isSongOffline(videoId: string): boolean {
  return getOfflineSongs().some((o) => o.song.videoId === videoId)
}

/** Descarga la canción completa del servidor y la guarda en la caché del service worker. */
export async function saveSongOffline(song: Song): Promise<void> {
  const url = getStreamUrl(song.videoId)
  const response = await fetch(url, { mode: 'cors' })
  if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
  const blob = await response.blob()
  const cache = await caches.open(OFFLINE_AUDIO_CACHE)
  const headers = new Headers()
  headers.set('Content-Type', response.headers.get('Content-Type') || blob.type || 'audio/mp4')
  headers.set('Content-Length', String(blob.size))
  await cache.put(url, new Response(blob, { status: 200, headers }))
  const list = getOfflineSongs().filter((o) => o.song.videoId !== song.videoId)
  setOfflineSongs([{ song, savedAt: Date.now(), size: blob.size }, ...list])
}

export async function removeSongOffline(videoId: string): Promise<void> {
  const cache = await caches.open(OFFLINE_AUDIO_CACHE)
  const keys = await cache.keys()
  const path = `/api/stream/${encodeURIComponent(videoId)}`
  await Promise.all(keys.filter((r) => new URL(r.url).pathname.endsWith(path)).map((r) => cache.delete(r)))
  setOfflineSongs(getOfflineSongs().filter((o) => o.song.videoId !== videoId))
}

export async function clearOfflineAudio(): Promise<void> {
  await caches.delete(OFFLINE_AUDIO_CACHE)
  setOfflineSongs([])
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null
  const e = await navigator.storage.estimate()
  return { usage: e.usage ?? 0, quota: e.quota ?? 0 }
}

// ============ Formato ============

export function formatBytes(n: number): string {
  return fmtBytes(n)
}

export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !isFinite(seconds) || seconds < 0) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export function timeAgo(iso: string | null | undefined): string {
  return fmtTimeAgo(iso)
}

// Pedir el token de medios al cargar, antes de que suene nada
if (typeof window !== 'undefined') queueMicrotask(() => void refreshMediaToken())
