import i18n from 'i18next'
import { getApi } from '../../services/api'

/** Actividad de yt-dlp (servidor 1.3.7): operaciones en curso, últimas terminadas y motivo de los fallos. */

export type ActivityKind = 'extract' | 'download' | 'mp3' | 'stream'
export type ActivityReason =
  | 'bot' | 'age' | 'private' | 'members' | 'region' | 'removed' | 'unavailable' | 'live' | 'format'
  | 'forbidden' | 'ratelimit' | 'challenge' | 'ffmpeg' | 'network' | 'disk' | 'other'

export interface ActivityOp {
  id: number
  kind: ActivityKind
  videoId: string
  title: string | null
  status: 'running' | 'done' | 'failed'
  phase: 'extracting' | 'downloading' | 'processing' | null
  started: number
  finished: number | null
  elapsed: number
  downloaded: number | null
  total: number | null
  speed: number | null
  eta: number | null
  detail: string | null
  reason: ActivityReason | null
  error: string | null
}

export interface ActivitySnapshot {
  active: ActivityOp[]
  recent: ActivityOp[]
  counters: { ok: number; failed: number }
  failures: number
  now: number
}

export interface VideoFailure {
  videoId: string
  title: string | null
  kind: ActivityKind
  reason: ActivityReason
  error: string
  time: number
}

export interface VideoActivity {
  videoId: string
  active: ActivityOp[]
  lastFailure: VideoFailure | null
  cached: boolean
}

export type CheckResult =
  | { ok: true; videoId: string; title: string | null; contentType: string | null; duration: number | null; cached: boolean }
  | { ok: false; videoId: string; reason: ActivityReason; error: string | null }

export async function getActivity(): Promise<ActivitySnapshot> {
  return (await getApi().get<ActivitySnapshot>('/api/admin/activity')).data
}

export async function getVideoActivity(videoId: string): Promise<VideoActivity> {
  return (await getApi().get<VideoActivity>(`/api/activity/${encodeURIComponent(videoId)}`, { timeout: 8000 })).data
}

export async function checkVideo(videoId: string): Promise<CheckResult> {
  return (await getApi().post<CheckResult>(`/api/activity/${encodeURIComponent(videoId)}/check`, null, { timeout: 90_000 })).data
}

/** Texto del motivo de un fallo ("YouTube pide iniciar sesión…"). */
export function reasonText(reason: ActivityReason | string | null | undefined): string {
  const key = (reason || 'other') as ActivityReason
  return i18n.t(`status:activity.reasons.${key}`, { defaultValue: i18n.t('status:activity.reasons.other') })
}

/** Id de vídeo a partir de un id suelto o de un enlace de YouTube / YouTube Music. */
export function parseVideoId(input: string): string | null {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  const m = s.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/)
  return m ? m[1] : null
}
