import { Song, getApi } from './api'

/** Importar playlists (contrato v1.3.0, sección 3). */

export interface ImportTrack {
  title: string
  artist: string
  album?: string | null
  duration?: number | null
}

export type ImportSource = 'spotify' | 'apple' | 'youtube' | 'text' | 'csv'

export interface ParsedImport {
  name: string
  source: ImportSource
  tracks: ImportTrack[]
}

export interface MatchResult {
  source: ImportTrack
  match: Song | null
  score: number
}

export interface MatchJob {
  status: 'running' | 'done' | 'error'
  done: number
  total: number
  results: MatchResult[]
  detail?: string
}

export async function parseImport(input: { url?: string; text?: string }): Promise<ParsedImport> {
  return (await getApi().post<ParsedImport>('/api/import/parse', input, { timeout: 60000 })).data
}

export async function startMatch(tracks: ImportTrack[]): Promise<string> {
  return (await getApi().post<{ job_id: string }>('/api/import/match', { tracks })).data.job_id
}

export async function getMatch(jobId: string): Promise<MatchJob> {
  return (await getApi().get<MatchJob>(`/api/import/match/${encodeURIComponent(jobId)}`)).data
}

/** Normaliza la puntuación a 0..1 (el contrato no fija la escala: admite 0..1 o 0..100). */
export function normalizeScore(score: number | null | undefined): number | null {
  if (score === null || score === undefined || !isFinite(score)) return null
  return score > 1 ? Math.min(1, score / 100) : Math.max(0, score)
}

/** ¿Parece una URL (una sola línea con http(s)://)? */
export function looksLikeUrl(text: string): boolean {
  const t = text.trim()
  return /^https?:\/\/\S+$/i.test(t)
}
