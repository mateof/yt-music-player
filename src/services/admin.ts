import { buildBackendUrl, getApi } from './api'

/** Estado del servidor, actualización de yt-dlp, reinicio y copias de seguridad (contrato v1.3.0, §7-8). */

export interface ServerErrorEntry {
  time: string
  level: string
  logger: string
  message: string
}

export interface ServerStatus {
  version: string
  uptime_s: number
  python: string
  yt_dlp: { version: string | null; latest?: string | null; update_available: boolean }
  ytmusicapi: string | null
  ffmpeg: boolean
  deno: boolean
  fpcalc: boolean
  disk: { data_bytes: number | null; cache_bytes: number | null; free_bytes: number | null; total_bytes: number | null }
  jobs: { running: number; queued: number; failed_24h: number }
  users: number
  errors: ServerErrorEntry[]
  backups: { last: string | null; count: number; pending_restore?: boolean }
  /** Extensión del servidor: hay cambios (yt-dlp o restauración) que se aplican al reiniciar. */
  restart_required?: boolean
  /** Servidor 1.4.0: avisos de configuración, IP bloqueadas por intentos fallidos y redes permitidas */
  security?: SecuritySummary
}

export type SecurityWarningCode = 'open_mode' | 'short_token' | 'docs_enabled' | 'forwarded_any'

export interface SecuritySummary {
  warnings: { code: SecurityWarningCode | string; level: 'danger' | 'warning' | 'info'; min?: number }[]
  blocked_ips: { ip: string; seconds: number }[]
  allowed_networks: string[]
  max_failures: number
  lockout_seconds: number
  /** Servidor 1.4.1: de dónde sale la clave del admin ('app' generada aquí, 'env' API_TOKEN, '' ninguna) */
  admin_key?: { source: 'app' | 'env' | ''; env_available: boolean }
}

/** Genera una clave de administrador nueva; la anterior deja de valer al momento. */
export async function rotateAdminKey(): Promise<string> {
  return (await getApi().post<{ token: string }>('/api/admin/security/admin-key')).data.token
}

/** Deja de usar la clave generada y vuelve a API_TOKEN del entorno. */
export async function restoreEnvAdminKey(): Promise<void> {
  await getApi().delete('/api/admin/security/admin-key')
}

export async function unblockIps(): Promise<void> {
  await getApi().post('/api/admin/security/unblock')
}

export async function revokeAllSessions(): Promise<number> {
  return (await getApi().post<{ revoked: number }>('/api/admin/sessions/revoke')).data.revoked
}

export type YtdlpUpdateState = 'idle' | 'running' | 'done' | 'error'

export interface YtdlpUpdateStatus {
  status: YtdlpUpdateState
  log: string
  version: string | null
  restart_required?: boolean
}

export interface BackupInfo {
  name: string
  size: number
  created_at: string
}

export interface RestoreResult {
  success: boolean
  restart_required?: boolean
  message?: string
}

export async function getServerStatus(): Promise<ServerStatus> {
  return (await getApi().get<ServerStatus>('/api/admin/status')).data
}

export async function startYtdlpUpdate(): Promise<void> {
  await getApi().post('/api/admin/ytdlp/update')
}

export async function getYtdlpUpdate(): Promise<YtdlpUpdateStatus> {
  const data = (await getApi().get<YtdlpUpdateStatus & { log: string | string[] }>('/api/admin/ytdlp/update')).data
  return { ...data, log: Array.isArray(data.log) ? data.log.join('\n') : data.log ?? '' }
}

export async function restartServer(): Promise<void> {
  await getApi().post('/api/admin/restart')
}

export async function listBackups(): Promise<BackupInfo[]> {
  const data = (await getApi().get<BackupInfo[] | { backups: BackupInfo[] }>('/api/admin/backups')).data
  return Array.isArray(data) ? data : data.backups ?? []
}

export async function createBackup(): Promise<BackupInfo> {
  return (await getApi().post<BackupInfo>('/api/admin/backups', undefined, { timeout: 120_000 })).data
}

export function backupDownloadUrl(name: string): string {
  return buildBackendUrl(`/api/admin/backups/${encodeURIComponent(name)}`)
}

export async function deleteBackup(name: string): Promise<void> {
  await getApi().delete(`/api/admin/backups/${encodeURIComponent(name)}`)
}

export async function restoreBackup(name: string): Promise<RestoreResult> {
  return (await getApi().post<RestoreResult>(`/api/admin/backups/${encodeURIComponent(name)}/restore`)).data
}

export async function restoreBackupUpload(file: File): Promise<RestoreResult> {
  const form = new FormData()
  form.append('file', file, file.name)
  return (await getApi().post<RestoreResult>('/api/admin/backups/restore', form, { timeout: 300_000 })).data
}

/** Anula una restauración preparada que aún no se ha aplicado (extensión del servidor). */
export async function cancelPendingRestore(): Promise<void> {
  await getApi().delete('/api/admin/backups/restore')
}

/** Registro de seguridad (servidor 1.4.23+): accesos fallidos, bloqueos, registros y acciones de admin. */
export interface AuditEntry {
  id: number
  at: string
  action: string
  ok: boolean
  user: string | null
  ip: string | null
  detail: Record<string, unknown> | null
}

export async function getAuditLog(failuresOnly = false): Promise<AuditEntry[]> {
  return (await getApi().get<{ entries: AuditEntry[] }>('/api/admin/audit', { params: { limit: 300, failures: failuresOnly } })).data.entries
}
