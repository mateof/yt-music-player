import { ChangeEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import {
  Archive, ArchiveRestore, CheckCircle2, Cpu, Download, Gauge, HardDrive, Copy, KeyRound, ListChecks, LogOut, Plus, Power, RefreshCw, ScrollText, ShieldCheck, ShieldAlert, Trash2, TriangleAlert, Unlock, Upload, XCircle,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getErrorMessage, setApiToken, triggerDownload } from '../services/api'
import {
  BackupInfo, SecuritySummary, ServerStatus, YtdlpUpdateStatus, backupDownloadUrl, cancelPendingRestore, createBackup, deleteBackup, getServerStatus, getYtdlpUpdate,
  listBackups, restartServer, restoreBackup, restoreBackupUpload, restoreEnvAdminKey, revokeAllSessions, rotateAdminKey, startYtdlpUpdate, unblockIps,
} from '../services/admin'
import { formatBytes, formatDateTime, formatDuration, formatNumber, formatPercent, timeAgo } from '../i18n/format'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { Dialog, EmptyState, ErrorBox, PageTitle, SkeletonCards, Spinner, copyText } from '../ui/primitives'
import { toast } from '../ui/toast'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { ActivityPanel } from '../features/activity/ActivityPanel'
import { AuditLogButton } from '../features/status/AuditLog'

const AUTO_REFRESH_MS = 10_000
const UPDATE_POLL_MS = 1500
const RESTART_TIMEOUT_MS = 120_000

function Panel({ title, icon: Icon, children, actions, className = '', id }: { title: string; icon: typeof Gauge; children: ReactNode; actions?: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`card p-5 scroll-mt-24 min-w-0 ${className}`} aria-label={title}>
      <div className="flex items-center gap-3 mb-4">
        <span className="grid place-items-center size-9 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><Icon className="size-5" /></span>
        <h2 className="text-base font-bold flex-1 min-w-0">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

function Bool({ value }: { value: boolean }) {
  const { t } = useTranslation('status')
  return value
    ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="size-4" aria-hidden /> {t('yes')}</span>
    : <span className="inline-flex items-center gap-1 text-muted"><XCircle className="size-4" aria-hidden /> {t('no')}</span>
}

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'danger' | 'accent' }) {
  return (
    <div className="rounded-xl bg-surface2/70 p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-xl font-extrabold tabular-nums ${tone === 'danger' ? 'text-danger' : tone === 'accent' ? 'text-accent' : ''}`}>{value}</dd>
    </div>
  )
}

/** Uso del disco: barra apilada (datos, caché, otros) con leyenda y valores en texto. */
function DiskPanel({ disk }: { disk: ServerStatus['disk'] }) {
  const { t } = useTranslation('status')
  const total = disk.total_bytes ?? 0
  const free = disk.free_bytes ?? 0
  const data = disk.data_bytes ?? 0
  const cache = disk.cache_bytes ?? 0
  const other = total ? Math.max(0, total - free - data - cache) : 0
  const pct = (n: number) => (total ? `${Math.min(100, (n / total) * 100)}%` : '0%')
  const used = total ? (total - free) / total : 0
  return (
    <Panel title={t('disk.title')} icon={HardDrive}>
      {total > 0 && (
        <>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-fg/10" aria-hidden>
            <span className="h-full bg-accent" style={{ width: pct(data) }} />
            <span className="h-full bg-warning" style={{ width: pct(cache) }} />
            <span className="h-full bg-fg/35" style={{ width: pct(other) }} />
          </div>
          <p className="mt-2 text-sm text-muted">{t('disk.used', { percent: formatPercent(used), free: formatBytes(free), total: formatBytes(total) })}</p>
        </>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-accent" aria-hidden /><dt className="text-muted">{t('disk.data')}</dt><dd className="ml-auto font-semibold tabular-nums">{disk.data_bytes == null ? '—' : formatBytes(data)}</dd></div>
        <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-warning" aria-hidden /><dt className="text-muted">{t('disk.cache')}</dt><dd className="ml-auto font-semibold tabular-nums">{disk.cache_bytes == null ? '—' : formatBytes(cache)}</dd></div>
        <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-fg/35" aria-hidden /><dt className="text-muted">{t('disk.other')}</dt><dd className="ml-auto font-semibold tabular-nums">{total ? formatBytes(other) : '—'}</dd></div>
        <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-fg/10 ring-1 ring-line" aria-hidden /><dt className="text-muted">{t('disk.free')}</dt><dd className="ml-auto font-semibold tabular-nums">{disk.free_bytes == null ? '—' : formatBytes(free)}</dd></div>
      </dl>
    </Panel>
  )
}

type LevelFilter = 'all' | 'ERROR' | 'WARNING'

function ErrorsPanel({ errors }: { errors: ServerStatus['errors'] }) {
  const { t } = useTranslation('status')
  const [level, setLevel] = useState<LevelFilter>('all')
  const shown = useMemo(() => errors.filter((e) => level === 'all' || (level === 'ERROR' ? ['ERROR', 'CRITICAL'].includes(e.level) : e.level === level)), [errors, level])
  return (
    <Panel
      title={t('errors.title')}
      icon={ScrollText}
      className="lg:col-span-2"
      actions={
        <select className="input !w-auto !py-1.5 text-sm" value={level} onChange={(e) => setLevel(e.target.value as LevelFilter)} aria-label={t('errors.filter')}>
          <option value="all">{t('errors.all', { count: errors.length })}</option>
          <option value="ERROR">{t('errors.onlyErrors')}</option>
          <option value="WARNING">{t('errors.onlyWarnings')}</option>
        </select>
      }
    >
      {shown.length === 0 ? <p className="text-sm text-muted">{t('errors.none')}</p> : (
        <ul className="space-y-1.5 max-h-[28rem] overflow-y-auto overscroll-contain pr-1">
          {shown.map((e, i) => {
            const danger = e.level === 'ERROR' || e.level === 'CRITICAL'
            return (
              <li key={`${e.time}-${i}`}>
                <details className="group rounded-xl bg-surface2/60 open:bg-surface2">
                  <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm list-none [&::-webkit-details-marker]:hidden">
                    <span className={`badge shrink-0 ${danger ? 'bg-danger/15 text-danger' : 'bg-warning/15 text-warning'}`}>{e.level}</span>
                    <span className="min-w-0 flex-1 truncate group-open:whitespace-normal">{e.message}</span>
                    <time dateTime={e.time} className="shrink-0 text-xs text-muted" title={formatDateTime(e.time)}>{timeAgo(e.time)}</time>
                  </summary>
                  <div className="px-3 pb-3 text-xs text-muted space-y-1">
                    <p><span className="font-semibold">{t('errors.logger')}:</span> <code>{e.logger}</code> · {formatDateTime(e.time)}</p>
                    <pre className="whitespace-pre-wrap break-words font-mono text-fg/90">{e.message}</pre>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

/** Clave del administrador: generarla desde la app (sustituye a API_TOKEN) o volver a la del entorno. */
function AdminKeySection({ info, onChanged }: { info: NonNullable<SecuritySummary['admin_key']>; onChanged: () => void }) {
  const { t } = useTranslation('status')
  const app = useApp()
  const [confirm, setConfirm] = useState<'rotate' | 'restore' | null>(null)
  const [busy, setBusy] = useState(false)
  const [revealed, setRevealed] = useState<string | null>(null)
  const open = info.source === ''

  const rotate = async () => {
    setBusy(true)
    try {
      const token = await rotateAdminKey()
      // Esta app pasa a usar la clave nueva al momento; los demás dispositivos tendrán que cambiarla
      setApiToken(token)
      setRevealed(token)
      app.refreshBackend()
      onChanged()
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const restore = async () => {
    setBusy(true)
    try {
      await restoreEnvAdminKey()
      toast(t('security.adminKey.restored'), 'success')
      app.refreshBackend()
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h3 className="mt-4 mb-1.5 text-sm font-semibold flex items-center gap-2"><KeyRound className="size-4" aria-hidden /> {t('security.adminKey.title')}</h3>
      <p className="text-sm text-muted">{t(`security.adminKey.source_${info.source || 'none'}`)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirm('rotate')}>
          <KeyRound className="size-4" aria-hidden /> {t(open ? 'security.adminKey.enable' : 'security.adminKey.rotate')}
        </button>
        {info.source === 'app' && info.env_available && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirm('restore')}>
            {t('security.adminKey.restore')}
          </button>
        )}
      </div>
      <ConfirmDialog open={confirm === 'rotate'} onClose={() => setConfirm(null)} danger
        title={t(open ? 'security.adminKey.enable' : 'security.adminKey.rotate')} confirmLabel={t('security.adminKey.rotateConfirm')}
        onConfirm={() => { void rotate() }}>
        <p>{t(open ? 'security.adminKey.enableText' : 'security.adminKey.rotateText')}</p>
        <p className="mt-2 text-sm text-muted">{t('security.adminKey.recovery')}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm === 'restore'} onClose={() => setConfirm(null)} danger
        title={t('security.adminKey.restore')} confirmLabel={t('security.adminKey.restoreConfirm')}
        onConfirm={() => { void restore() }}>
        <p>{t('security.adminKey.restoreText')}</p>
      </ConfirmDialog>
      <Dialog open={revealed !== null} onClose={() => setRevealed(null)} title={t('security.adminKey.newTitle')} dismissible={false}
        footer={<button type="button" className="btn btn-primary" onClick={() => setRevealed(null)}>{t('security.adminKey.saved')}</button>}>
        <div className="space-y-3">
          <p className="text-sm text-muted">{t('security.adminKey.newText')}</p>
          <div className="flex gap-2">
            <label htmlFor="new-admin-key" className="sr-only">{t('security.adminKey.title')}</label>
            <input id="new-admin-key" readOnly value={revealed ?? ''} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn btn-primary shrink-0"
              onClick={async () => toast((await copyText(revealed ?? '')) ? t('security.adminKey.copied') : t('security.adminKey.copyFailed'), 'info')}>
              <Copy className="size-4" aria-hidden /> {t('security.adminKey.copy')}
            </button>
          </div>
          <p className="text-sm">{t('security.adminKey.otherDevices')}</p>
        </div>
      </Dialog>
    </>
  )
}

/** Seguridad: avisos de configuración, IP bloqueadas y cierre de todas las sesiones. */
function SecurityPanel({ security, onChanged }: { security: SecuritySummary; onChanged: () => void }) {
  const { t } = useTranslation('status')
  const [busy, setBusy] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const ok = security.warnings.every((w) => w.level === 'info')
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await fn()
      toast(done, 'success')
      onChanged()
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel id="status-security" title={t('security.title')} icon={ok ? ShieldCheck : ShieldAlert}>
      {security.warnings.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="size-4 shrink-0" aria-hidden /> {t('security.allGood')}</p>
      ) : (
        <ul className="space-y-2">
          {security.warnings.map((w) => (
            <li key={w.code} className={`rounded-xl p-2.5 text-sm ${w.level === 'danger' ? 'bg-danger/10' : w.level === 'warning' ? 'bg-warning/10' : 'bg-surface2/70'}`}>
              <p className="font-medium flex items-start gap-2">
                <TriangleAlert className={`size-4 mt-0.5 shrink-0 ${w.level === 'danger' ? 'text-danger' : w.level === 'warning' ? 'text-warning' : 'text-muted'}`} aria-hidden />
                {t(`security.warnings.${w.code}`, { defaultValue: w.code, min: w.min })}
              </p>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">{t('security.lockout')}</dt>
        <dd>{t('security.lockoutValue', { count: security.max_failures, minutes: Math.round(security.lockout_seconds / 60) })}</dd>
        <dt className="text-muted">{t('security.networks')}</dt>
        <dd className="break-words">{security.allowed_networks.length ? security.allowed_networks.join(', ') : t('security.anyNetwork')}</dd>
      </dl>
      {security.admin_key && <AdminKeySection info={security.admin_key} onChanged={onChanged} />}
      <h3 className="mt-4 mb-1.5 text-sm font-semibold">{t('security.blocked', { count: security.blocked_ips.length })}</h3>
      {security.blocked_ips.length === 0 ? <p className="text-sm text-muted">{t('security.noneBlocked')}</p> : (
        <ul className="text-sm space-y-1">
          {security.blocked_ips.map((b) => (
            <li key={b.ip} className="flex justify-between gap-2"><code className="truncate">{b.ip}</code><span className="text-muted shrink-0">{t('security.remaining', { minutes: Math.max(1, Math.ceil(b.seconds / 60)) })}</span></li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {security.blocked_ips.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(unblockIps, t('security.unblocked'))}>
            <Unlock className="size-4" aria-hidden /> {t('security.unblock')}
          </button>
        )}
        <AuditLogButton />
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirmRevoke(true)}>
          <LogOut className="size-4" aria-hidden /> {t('security.revoke')}
        </button>
      </div>
      <ConfirmDialog open={confirmRevoke} onClose={() => setConfirmRevoke(false)} title={t('security.revoke')} confirmLabel={t('security.revokeConfirm')} danger
        onConfirm={() => { run(revokeAllSessions, t('security.revokeDone')) }}>
        <p>{t('security.revokeText')}</p>
      </ConfirmDialog>
    </Panel>
  )
}

/** Actualizar yt-dlp: lanzar, seguir el log y ofrecer el reinicio al terminar. */
function YtdlpPanel({ status, onRestart }: { status: ServerStatus; onRestart: () => void }) {
  const { t } = useTranslation('status')
  const [update, setUpdate] = useState<YtdlpUpdateStatus | null>(null)
  const [starting, setStarting] = useState(false)
  const logRef = useRef<HTMLPreElement>(null)
  const running = update?.status === 'running'

  // Recuperar una actualización en curso al abrir la vista
  useEffect(() => {
    getYtdlpUpdate().then((u) => { if (u.status !== 'idle') setUpdate(u) }).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      getYtdlpUpdate().then((u) => {
        setUpdate(u)
        if (u.status === 'done') toast(t('ytdlp.done', { version: u.version ?? '' }), 'success')
        if (u.status === 'error') toast(t('ytdlp.failed'), 'error')
      }).catch(() => undefined)
    }, UPDATE_POLL_MS)
    return () => window.clearInterval(id)
  }, [running, t])

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [update?.log])

  const start = async () => {
    setStarting(true)
    try {
      await startYtdlpUpdate()
      setUpdate({ status: 'running', log: '', version: null })
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setStarting(false)
    }
  }

  const y = status.yt_dlp
  const needsRestart = update?.status === 'done' || !!update?.restart_required
  return (
    <Panel id="status-ytdlp" title={t('ytdlp.title')} icon={Download}>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div><dt className="text-xs text-muted">{t('ytdlp.installed')}</dt><dd className="font-semibold">{y.version ?? '—'}</dd></div>
        <div><dt className="text-xs text-muted">{t('ytdlp.latest')}</dt><dd className="font-semibold">{y.latest ?? t('ytdlp.unknown')}</dd></div>
      </dl>
      <p className={`mt-3 text-sm ${y.update_available ? 'text-warning' : 'text-muted'}`}>{y.update_available ? t('ytdlp.available') : t('ytdlp.upToDate')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={start} disabled={starting || running}>
          {starting || running ? <Spinner className="size-4 !text-current" label={t('ytdlp.running')} /> : <RefreshCw className="size-4" aria-hidden />} {running ? t('ytdlp.running') : t('ytdlp.update')}
        </button>
        {needsRestart && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRestart}><Power className="size-4" aria-hidden /> {t('restart.button')}</button>
        )}
      </div>
      {update && (
        <>
          <p role="status" className={`mt-3 text-sm ${update.status === 'error' ? 'text-danger' : update.status === 'done' ? 'text-success' : 'text-muted'}`}>
            {t(`ytdlp.state.${update.status}`, { version: update.version ?? '' })}
          </p>
          {update.log && (
            <pre ref={logRef} tabIndex={0} aria-label={t('ytdlp.log')} aria-live="polite" className="mt-2 max-h-56 overflow-auto rounded-xl bg-surface2 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">{update.log}</pre>
          )}
        </>
      )}
    </Panel>
  )
}

function BackupsPanel({ status, onChanged, onRestart }: { status: ServerStatus; onChanged: () => void; onRestart: () => void }) {
  const { t } = useTranslation('status')
  const [items, setItems] = useState<BackupInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [toDelete, setToDelete] = useState<BackupInfo | null>(null)
  const [toRestore, setToRestore] = useState<BackupInfo | null>(null)
  const [upload, setUpload] = useState<File | null>(null)
  const [askRestart, setAskRestart] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    setError(null)
    listBackups().then(setItems).catch((e) => setError(getErrorMessage(e)))
  }, [])
  useEffect(load, [load, status.backups.count])

  const create = async () => {
    setCreating(true)
    try {
      const b = await createBackup()
      toast(t('backups.created', { name: b?.name ?? '' }), 'success')
      load()
      onChanged()
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setCreating(false)
    }
  }

  const afterRestore = (message?: string) => {
    toast(message || t('backups.prepared'), 'success', { timeout: 8000 })
    onChanged()
    setAskRestart(true)
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null
    e.target.value = ''
    if (!f) return
    if (!/\.zip$/i.test(f.name)) {
      toast(t('backups.notZip'), 'error')
      return
    }
    setUpload(f)
  }

  const pending = !!status.backups.pending_restore
  return (
    <Panel
      title={t('backups.title')}
      icon={Archive}
      className="lg:col-span-2"
      actions={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}><Upload className="size-4" aria-hidden /> <span className="max-sm:sr-only">{t('backups.upload')}</span></button>
          <button type="button" className="btn btn-primary btn-sm" onClick={create} disabled={creating}>
            {creating ? <Spinner className="size-4 !text-current" /> : <Plus className="size-4" aria-hidden />} <span className="max-sm:sr-only">{t('backups.create')}</span>
          </button>
          <input ref={fileRef} type="file" accept=".zip,application/zip" className="sr-only" tabIndex={-1} aria-hidden onChange={onFile} />
        </div>
      }
    >
      <p className="text-sm text-muted mb-3">
        {status.backups.last ? t('backups.summary', { count: status.backups.count, when: timeAgo(status.backups.last) }) : t('backups.summaryNone')}
      </p>
      {pending && (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <TriangleAlert className="size-5 text-warning shrink-0" aria-hidden />
          <p className="flex-1 min-w-48">{t('backups.pending')}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRestart}><Power className="size-4" aria-hidden /> {t('restart.button')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
            try {
              await cancelPendingRestore()
              toast(t('backups.pendingCancelled'), 'success')
              onChanged()
            } catch (e) {
              toast(getErrorMessage(e), 'error')
            }
          }}>{t('backups.cancelPending')}</button>
        </div>
      )}
      {error ? <ErrorBox onRetry={load}>{error}</ErrorBox> : !items ? <Spinner className="size-6" /> : items.length === 0 ? (
        <EmptyState icon={<Archive />} title={t('backups.emptyTitle')}>{t('backups.emptyText')}</EmptyState>
      ) : (
        <ul className="divide-y divide-line/50 rounded-2xl border border-line/60" aria-label={t('backups.title')}>
          {items.map((b) => (
            <li key={b.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <Archive className="size-5 text-muted shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm truncate">{b.name}</p>
                <p className="text-xs text-muted">{formatDateTime(b.created_at)} · {formatBytes(b.size)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => triggerDownload(backupDownloadUrl(b.name), b.name)} aria-label={t('backups.downloadLabel', { name: b.name })} title={t('backups.download')}><Download className="size-4" aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => setToRestore(b)} aria-label={t('backups.restoreLabel', { name: b.name })} title={t('backups.restore')}><ArchiveRestore className="size-4" aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-sm text-danger" onClick={() => setToDelete(b)} aria-label={t('backups.deleteLabel', { name: b.name })} title={t('backups.delete')}><Trash2 className="size-4" aria-hidden /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} title={t('backups.deleteTitle')} confirmLabel={t('backups.delete')} danger onConfirm={async () => {
        if (!toDelete) return
        try {
          await deleteBackup(toDelete.name)
          toast(t('backups.deleted'), 'success')
          load()
          onChanged()
        } catch (e) {
          toast(getErrorMessage(e), 'error')
        }
      }}>
        <p>{t('backups.deleteText', { name: toDelete?.name ?? '' })}</p>
      </ConfirmDialog>

      <ConfirmDialog open={!!toRestore} onClose={() => setToRestore(null)} title={t('backups.restoreTitle')} confirmLabel={t('backups.restore')} danger onConfirm={async () => {
        if (!toRestore) return
        try {
          const r = await restoreBackup(toRestore.name)
          afterRestore(r.message)
        } catch (e) {
          toast(getErrorMessage(e), 'error')
        }
      }}>
        <p>{t('backups.restoreText', { name: toRestore?.name ?? '' })}</p>
        <p className="mt-2 text-sm text-warning">{t('backups.restoreWarning')}</p>
      </ConfirmDialog>

      <ConfirmDialog open={!!upload} onClose={() => setUpload(null)} title={t('backups.uploadTitle')} confirmLabel={t('backups.uploadConfirm')} danger onConfirm={async () => {
        if (!upload) return
        try {
          const r = await restoreBackupUpload(upload)
          afterRestore(r.message)
        } catch (e) {
          toast(getErrorMessage(e), 'error')
        }
      }}>
        <p>{t('backups.uploadText', { name: upload?.name ?? '', size: formatBytes(upload?.size ?? 0) })}</p>
        <p className="mt-2 text-sm text-warning">{t('backups.restoreWarning')}</p>
      </ConfirmDialog>

      <ConfirmDialog open={askRestart} onClose={() => setAskRestart(false)} title={t('restart.title')} confirmLabel={t('restart.now')} onConfirm={() => { setAskRestart(false); onRestart() }}>
        <p>{t('backups.restartNow')}</p>
      </ConfirmDialog>
    </Panel>
  )
}

/** Panel de estado del servidor (admin): versiones, disco, trabajos, errores, yt-dlp y copias de seguridad. */
export function StatusView() {
  const { t } = useTranslation('status')
  const app = useApp()
  useDocumentTitle(t('title'))
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)
  const [confirmRestart, setConfirmRestart] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const enabled = app.isAdmin && app.hasFeature('status')
  const [params] = useSearchParams()
  const section = params.get('section')
  // ?section=ytdlp (desde Ajustes): ir al panel de yt-dlp en cuanto se pinte
  const hasStatus = !!status
  useEffect(() => {
    if (!section || !hasStatus) return
    // Después de que la navegación restaure el scroll arriba
    const timer = window.setTimeout(() => document.getElementById(`status-${section}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 400)
    return () => window.clearTimeout(timer)
  }, [section, hasStatus])

  const load = useCallback((quiet = false) => {
    if (!quiet) setLoading(true)
    getServerStatus()
      .then((s) => { setStatus(s); setError(null); setLoadedAt(Date.now()) })
      .catch((e) => { if (!quiet) setError(getErrorMessage(e)) })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (enabled) load()
  }, [enabled, load, app.backendUrl])

  // Refresco automático solo con la pestaña visible (y nunca durante un reinicio)
  useEffect(() => {
    if (!enabled || restarting) return
    const tick = () => { if (document.visibilityState === 'visible') load(true) }
    const id = window.setInterval(tick, AUTO_REFRESH_MS)
    const onVis = () => { if (document.visibilityState === 'visible') load(true) }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [enabled, restarting, load])

  /** Pide el reinicio y espera a que el servidor vuelva (su uptime se reinicia). */
  const restart = async () => {
    setRestarting(true)
    const startedAt = Date.now()
    try {
      await restartServer()
    } catch (e) {
      setRestarting(false)
      toast(getErrorMessage(e), 'error')
      return
    }
    toast(t('restart.requested'), 'info')
    const poll = async (): Promise<void> => {
      if (Date.now() - startedAt > RESTART_TIMEOUT_MS) {
        setRestarting(false)
        toast(t('restart.timeout'), 'error')
        return
      }
      try {
        const s = await getServerStatus()
        const elapsed = (Date.now() - startedAt) / 1000
        if (s.uptime_s <= elapsed + 2) {
          setStatus(s)
          setLoadedAt(Date.now())
          setRestarting(false)
          app.refreshBackend()
          toast(t('restart.back', { version: s.version }), 'success')
          return
        }
      } catch {
        // aún reiniciando
      }
      window.setTimeout(poll, 2000)
    }
    window.setTimeout(poll, 2500)
  }

  if (!app.isAdmin) return <EmptyState icon={<Gauge />} title={t('title')}>{t('adminOnly')}</EmptyState>
  if (!app.health && !app.healthError) return <div className="grid place-items-center py-20"><Spinner className="size-7" /></div>
  if (!app.hasFeature('status')) return <EmptyState icon={<Gauge />} title={t('title')}>{t('unsupported')}</EmptyState>

  return (
    <div>
      <PageTitle
        eyebrow={t('eyebrow')}
        subtitle={loadedAt ? t('updatedAt', { when: timeAgo(loadedAt) }) : undefined}
        actions={
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()} disabled={loading || restarting}>
              {loading ? <Spinner className="size-4" /> : <RefreshCw className="size-4" aria-hidden />} {t('refresh')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRestart(true)} disabled={restarting}><Power className="size-4" aria-hidden /> {t('restart.button')}</button>
          </>
        }
      >
        {t('title')}
      </PageTitle>

      {restarting && (
        <div role="status" aria-live="polite" className="mb-4 flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-3 text-sm">
          <Spinner className="size-5" /> <p>{t('restart.waiting')}</p>
        </div>
      )}
      {status?.restart_required && !restarting && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <TriangleAlert className="size-5 text-warning shrink-0" aria-hidden />
          <p className="flex-1 min-w-48">{t('restart.required')}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirmRestart(true)}><Power className="size-4" aria-hidden /> {t('restart.button')}</button>
        </div>
      )}

      {error && !status ? <ErrorBox onRetry={() => load()}>{error}</ErrorBox> : !status ? <SkeletonCards count={4} /> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title={t('summary.title')} icon={Gauge}>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <Stat label={t('summary.uptime')} value={<span className="text-base">{formatDuration(status.uptime_s, 'short')}</span>} />
              <Stat label={t('summary.users')} value={formatNumber(status.users)} />
              <Stat label={t('summary.running')} value={formatNumber(status.jobs.running)} tone={status.jobs.running ? 'accent' : undefined} />
              <Stat label={t('summary.queued')} value={formatNumber(status.jobs.queued)} />
              <Stat label={t('summary.failed')} value={formatNumber(status.jobs.failed_24h)} tone={status.jobs.failed_24h ? 'danger' : undefined} />
              <Stat label={t('summary.errors')} value={formatNumber(status.errors.length)} tone={status.errors.some((e) => e.level === 'ERROR' || e.level === 'CRITICAL') ? 'danger' : undefined} />
            </dl>
          </Panel>

          <Panel title={t('versions.title')} icon={Cpu}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t('versions.server')}</dt><dd className="font-semibold">v{status.version}</dd>
              <dt className="text-muted">{t('versions.app')}</dt><dd className="font-semibold">v{__APP_VERSION__}</dd>
              <dt className="text-muted">Python</dt><dd className="font-semibold">{status.python}</dd>
              <dt className="text-muted">yt-dlp</dt><dd className="font-semibold">{status.yt_dlp.version ?? '—'}</dd>
              <dt className="text-muted">ytmusicapi</dt><dd className="font-semibold">{status.ytmusicapi ?? '—'}</dd>
              <dt className="text-muted">FFmpeg</dt><dd><Bool value={status.ffmpeg} /></dd>
              <dt className="text-muted">Deno</dt><dd><Bool value={status.deno} /></dd>
              <dt className="text-muted" title={t('versions.fpcalcHint')}>fpcalc</dt><dd><Bool value={status.fpcalc} /></dd>
            </dl>
          </Panel>

          {status.security && <SecurityPanel security={status.security} onChanged={() => load(true)} />}
          <DiskPanel disk={status.disk} />
          <YtdlpPanel status={status} onRestart={() => setConfirmRestart(true)} />
          {app.hasFeature('activity') && <ActivityPanel initialVideo={params.get('video')} />}
          <ErrorsPanel errors={status.errors ?? []} />
          {app.hasFeature('backups') && <BackupsPanel status={status} onChanged={() => load(true)} onRestart={() => setConfirmRestart(true)} />}
          {!app.hasFeature('backups') && (
            <Panel title={t('backups.title')} icon={ListChecks} className="lg:col-span-2"><p className="text-sm text-muted">{t('backups.unsupported')}</p></Panel>
          )}
        </div>
      )}

      <ConfirmDialog open={confirmRestart} onClose={() => setConfirmRestart(false)} title={t('restart.title')} confirmLabel={t('restart.now')} danger onConfirm={() => { restart() }}>
        <p>{t('restart.text')}</p>
        {(status?.jobs.running ?? 0) > 0 && <p className="mt-2 text-sm text-warning">{t('restart.jobsWarning', { count: status?.jobs.running ?? 0 })}</p>}
      </ConfirmDialog>
    </div>
  )
}
