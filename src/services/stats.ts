import { Song, getApi } from './api'

/** Estadísticas de escucha y mixes (contrato v1.3.0, feature "stats"). */

export type StatsPeriod = 'all' | 'year' | 'month' | 'week'

export interface StatsTrack {
  track: Song
  plays: number
  minutes: number
}

export interface StatsArtist {
  artist: string
  plays: number
  minutes: number
  thumbnail: string | null
}

export interface StatsAlbum {
  album: string
  artist?: string | null
  plays: number
  minutes: number
  thumbnail?: string | null
}

export interface ListeningStats {
  total_plays: number
  total_minutes: number
  unique_tracks: number
  unique_artists: number
  top_tracks: StatsTrack[]
  top_artists: StatsArtist[]
  top_albums: StatsAlbum[]
  /** Reproducciones por mes (12), día de la semana (7, lunes primero) y hora (24). */
  by_month: number[]
  by_weekday: number[]
  by_hour: number[]
  longest_streak_days: number
  first_play: { played_at: string; track: Song } | null
  years: number[]
}

export interface Mix {
  id: string
  title: string
  description: string
  tracks: Song[]
}

/** Normaliza una canción que puede venir incompleta del historial. */
export function toSong(s: Partial<Song> & { videoId: string }): Song {
  return {
    ...s,
    videoId: s.videoId,
    title: s.title || '',
    artist: s.artist || '',
    // Algunos mixes (radio) llegan sin miniatura: la de YouTube existe para cualquier vídeo
    thumbnail: s.thumbnail ?? `https://i.ytimg.com/vi/${encodeURIComponent(s.videoId)}/mqdefault.jpg`,
    duration: s.duration ?? null,
    durationSeconds: s.durationSeconds ?? 0,
  }
}

function numbers(a: unknown, n: number): number[] {
  return Array.isArray(a) && a.length === n ? a.map((x) => Number(x) || 0) : new Array(n).fill(0)
}

export async function getStats(opts: { year?: number; period?: StatsPeriod } = {}): Promise<ListeningStats> {
  const params: Record<string, string | number> = {}
  if (opts.year) params.year = opts.year
  else if (opts.period) params.period = opts.period
  const data = (await getApi().get<ListeningStats>('/api/me/stats', { params })).data
  const first = data.first_play && typeof data.first_play === 'object' && data.first_play.track?.videoId
    ? { played_at: data.first_play.played_at, track: toSong(data.first_play.track) }
    : null
  return {
    total_plays: Number(data.total_plays) || 0,
    total_minutes: Number(data.total_minutes) || 0,
    unique_tracks: Number(data.unique_tracks) || 0,
    unique_artists: Number(data.unique_artists) || 0,
    longest_streak_days: Number(data.longest_streak_days) || 0,
    top_tracks: (data.top_tracks ?? []).filter((t) => t?.track?.videoId).map((t) => ({ ...t, track: toSong(t.track) })),
    top_artists: (data.top_artists ?? []).filter((a) => a?.artist),
    top_albums: (data.top_albums ?? []).filter((a) => a?.album),
    by_month: numbers(data.by_month, 12),
    by_weekday: numbers(data.by_weekday, 7),
    by_hour: numbers(data.by_hour, 24),
    first_play: first,
    years: Array.isArray(data.years) ? data.years.map(Number).filter(Boolean) : [],
  }
}

export async function getMixes(): Promise<Mix[]> {
  const data = (await getApi().get<Mix[] | { mixes: Mix[] }>('/api/me/mixes')).data
  const list = Array.isArray(data) ? data : data?.mixes ?? []
  return list.map((m) => ({ ...m, tracks: (m.tracks ?? []).filter((t) => t?.videoId).map(toSong) }))
}
