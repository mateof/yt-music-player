import axios, { AxiosInstance } from 'axios'
import { Song, createPublicClient, getApi, normalizeBackendUrl } from './api'
import { isNativeApp } from '../native/platform'
import { previewQuery } from '../features/preview/preview'

/**
 * Modo fiesta (contrato v1.3.0, sección 2).
 * - Anfitrión: con el token normal (getApi()).
 * - Invitados: públicos, solo servidor + código; se identifican con la cabecera X-Guest-Id.
 */

export interface PartyItem {
  id: string
  videoId: string
  title: string
  artist: string
  thumbnail: string | null
  /** Segundos (el contrato no fija el tipo: puede llegar como número o "m:ss"). */
  duration: number | string | null
  added_by: string | null
  votes: number
  my_vote?: number | null
}

export interface Party {
  code: string
  name: string
  now_playing: PartyItem | null
  queue: PartyItem[]
  guests_count: number
  created_at: string
  allow_guests_search?: boolean
  max_per_guest?: number
}

export interface PartySuggestions {
  forParty: Song[]
  top: Song[]
  trending: Song[]
  country: string
}

export interface CreatePartyInput {
  name?: string
  allow_guests_search: boolean
  max_per_guest: number
}

/** 8 caracteres desde el servidor 1.4.23 (6 en las fiestas anteriores) */
export const PARTY_CODE_RE = /^[A-Z0-9]{6,10}$/

export function normalizePartyCode(code: string): string {
  return code.trim().toUpperCase()
}

/** Segundos a partir de la duración de un elemento (número, "m:ss" o "h:mm:ss"). */
export function partyItemSeconds(d: PartyItem['duration']): number {
  if (typeof d === 'number') return isFinite(d) ? d : 0
  if (!d) return 0
  const parts = String(d).split(':').map(Number)
  if (parts.some((n) => !isFinite(n))) return 0
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}

export function partyItemToSong(item: PartyItem): Song {
  const secs = partyItemSeconds(item.duration)
  const m = Math.floor(secs / 60)
  const s = Math.floor(secs % 60)
  return {
    videoId: item.videoId,
    title: item.title,
    artist: item.artist,
    thumbnail: item.thumbnail,
    duration: secs ? `${m}:${String(s).padStart(2, '0')}` : null,
    durationSeconds: secs,
  }
}

/** Ordena la cola como lo hará el servidor en /next: más votos primero (empate → orden de llegada). */
export function sortPartyQueue(queue: PartyItem[]): PartyItem[] {
  return queue.map((item, i) => ({ item, i })).sort((a, b) => b.item.votes - a.item.votes || a.i - b.i).map((x) => x.item)
}

/** Web pública del frontend: los invitados abren el enlace aquí (configurable con VITE_PUBLIC_WEB_URL). */
export const PUBLIC_WEB_URL: string = import.meta.env.VITE_PUBLIC_WEB_URL || 'https://mateof.github.io/yt-music-player/'

/** IP o nombre que solo existe en este equipo o en la red local. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1'
    || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    || /^169\.254\./.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h)
}

/**
 * Enlace de invitación: `<frontend>/#/party/CODE?server=<url-backend>`.
 * Desde la app Android (http://localhost) o un frontend local el origen no sirve a otros
 * dispositivos, así que se usa la web pública.
 */
export function partyInviteUrl(code: string, server: string): string {
  const local = isNativeApp() || isPrivateHost(window.location.hostname)
  const base = local ? PUBLIC_WEB_URL : `${window.location.origin}${window.location.pathname}`
  return `${base}#/party/${encodeURIComponent(code)}?server=${encodeURIComponent(normalizeBackendUrl(server))}`
}

// ---------- Anfitrión ----------

export async function createParty(input: CreatePartyInput): Promise<Party> {
  return (await getApi().post<Party>('/api/party', input)).data
}

/** Fiesta activa del usuario o null si no hay (404). */
export async function getMyParty(): Promise<Party | null> {
  try {
    return (await getApi().get<Party>('/api/party')).data
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404) return null
    throw e
  }
}

export async function endParty(code: string): Promise<void> {
  await getApi().delete(`/api/party/${encodeURIComponent(code)}`)
}

/** Saca la siguiente (más votada) y la marca como now_playing. null si la cola está vacía. */
export async function nextPartyTrack(code: string): Promise<PartyItem | null> {
  const data = (await getApi().post<{ track: PartyItem | null } | PartyItem | null>(`/api/party/${encodeURIComponent(code)}/next`)).data
  if (!data) return null
  if ('track' in data) return data.track ?? null
  return 'videoId' in data ? data : null
}

export async function removePartyItem(code: string, itemId: string): Promise<void> {
  await getApi().delete(`/api/party/${encodeURIComponent(code)}/tracks/${encodeURIComponent(itemId)}`)
}

// ---------- Invitados ----------

export interface GuestIdentity {
  guest_id: string
  name: string
}

function guestKey(server: string, code: string): string {
  return `yt-party-guest:${normalizeBackendUrl(server)}:${code}`
}

export function getGuestIdentity(server: string, code: string): GuestIdentity | null {
  try {
    const v = JSON.parse(localStorage.getItem(guestKey(server, code)) || 'null') as GuestIdentity | null
    return v && typeof v.guest_id === 'string' ? v : null
  } catch {
    return null
  }
}

export function setGuestIdentity(server: string, code: string, id: GuestIdentity | null): void {
  try {
    if (id) localStorage.setItem(guestKey(server, code), JSON.stringify(id))
    else localStorage.removeItem(guestKey(server, code))
  } catch {
    // sin almacenamiento: la identidad dura lo que la pestaña
  }
}

/** Nombre que el invitado usó la última vez (en cualquier fiesta) para rellenar el formulario. */
const LAST_NAME_KEY = 'yt-party-guest-name'
export function getLastGuestName(): string {
  try {
    return localStorage.getItem(LAST_NAME_KEY) || ''
  } catch {
    return ''
  }
}
export function setLastGuestName(name: string): void {
  try {
    localStorage.setItem(LAST_NAME_KEY, name)
  } catch {
    // ignorar
  }
}

export class GuestPartyClient {
  private http: AxiosInstance
  private server: string
  constructor(server: string, private code: string, private guestId: string | null = null) {
    this.http = createPublicClient(server)
    this.server = normalizeBackendUrl(server)
  }

  setGuestId(id: string | null): void {
    this.guestId = id
  }

  private headers(): Record<string, string> {
    return this.guestId ? { 'X-Guest-Id': this.guestId } : {}
  }

  private path(suffix = ''): string {
    return `/api/party/${encodeURIComponent(this.code)}${suffix}`
  }

  async get(signal?: AbortSignal): Promise<Party> {
    return (await this.http.get<Party>(this.path(), { headers: this.headers(), signal })).data
  }

  async join(name: string): Promise<string> {
    return (await this.http.post<{ guest_id: string }>(this.path('/join'), { name }, { headers: this.headers() })).data.guest_id
  }

  async search(q: string, signal?: AbortSignal): Promise<Song[]> {
    const data = (await this.http.get<Song[] | { results: Song[] }>(this.path('/search'), { params: { q }, headers: this.headers(), signal })).data
    return Array.isArray(data) ? data : data?.results ?? []
  }

  /** Sugerencias (servidor ≥ 1.4.19): parecidas a lo que suena, lo más escuchado del país y tendencias. */
  async suggestions(country: string, signal?: AbortSignal): Promise<PartySuggestions> {
    return (await this.http.get<PartySuggestions>(this.path('/suggestions'), { params: { country }, headers: this.headers(), signal })).data
  }

  /** Muestra corta para <audio> (no lleva cabeceras: el código de la fiesta va en la ruta). */
  previewUrl(song: Song): string {
    return `${this.server}${this.path(`/preview/${encodeURIComponent(song.videoId)}`)}?${previewQuery(song)}`
  }

  async propose(song: Song): Promise<PartyItem> {
    return (await this.http.post<PartyItem>(this.path('/tracks'), {
      videoId: song.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: song.thumbnail,
      duration: song.durationSeconds || null,
    }, { headers: this.headers() })).data
  }

  async vote(itemId: string, value: 1 | 0 | -1): Promise<void> {
    await this.http.post(this.path(`/tracks/${encodeURIComponent(itemId)}/vote`), { value }, { headers: this.headers() })
  }
}

export function httpStatus(e: unknown): number | null {
  return axios.isAxiosError(e) ? e.response?.status ?? null : null
}
