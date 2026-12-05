import { useState } from 'react'
import { CalendarClock, Copy, KeyRound, Play, Plus, Shield, Trash2, UserPlus, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  AppUser, MediaKind, Schedule, createUser, deleteSchedule, deleteUser, getErrorMessage, getSchedules, getUsersOverview, regenerateUserToken, runSchedule, updateSchedule, timeAgo,
} from '../services/api'
import { useApp } from '../context/AppContext'
import { InvitesSection, LimitDefaults, RegistrationSettings, UsageLine, UserLimitsButton } from '../features/users/UsersAdmin'
import { useJobs } from '../context/JobsContext'
import { useAsync } from '../ui/useAsync'
import { Dialog, EmptyState, ErrorBox, PageTitle, SkeletonRows, Spinner, Switch, copyText } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { toast } from '../ui/toast'
import { ConfirmDialog, INTERVALS } from '../components/dialogs/dialogs'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { formatDateTime } from '../i18n/format'
import { MediaChoice } from '../features/video/MediaChoice'

function intervalLabel(h: number, t: TFunction<'admin'>): string {
  if (h === 168) return t('interval.weekly')
  if (h >= 24 && h % 24 === 0) return t('interval.days', { count: h / 24 })
  return t('interval.hours', { count: h })
}

// ================= Programaciones =================

export function SchedulesView() {
  const app = useApp()
  const jobs = useJobs()
  // Solo administradores (servidor 1.4.23+: la lista ya no es pública para los demás)
  const res = useAsync(getSchedules, [], { enabled: app.isAdmin })
  const [toDelete, setToDelete] = useState<Schedule | null>(null)
  const [editing, setEditing] = useState<Schedule | null>(null)
  const { t: tc } = useTranslation('common')
  const { t } = useTranslation('admin')
  useDocumentTitle(t('schedules.title'))

  const patch = async (s: Schedule, changes: Partial<Schedule>) => {
    try {
      const updated = await updateSchedule(s.id, changes)
      res.setData((list) => list?.map((x) => (x.id === s.id ? updated : x)) ?? null)
    } catch (e) {
      toast(getErrorMessage(e, t('schedules.updateFailed')), 'error')
    }
  }

  const run = async (s: Schedule) => {
    try {
      const r = await runSchedule(s.id)
      jobs.trackJob(r.job_id)
      toast(t('schedules.running', { name: s.name }), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('schedules.runFailed')), 'error')
    }
  }

  if (!app.isAdmin) return <EmptyState icon={<Shield />} title={t('adminOnly')} />

  return (
    <div>
      <PageTitle eyebrow={t('schedules.eyebrow')} subtitle={t('schedules.subtitle')}>{t('schedules.title')}</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={4} /> : (res.data?.length ?? 0) === 0 ? (
        <EmptyState icon={<CalendarClock />} title={t('schedules.empty')} action={<TLink to="/library" className="btn btn-primary"><Plus className="size-4" aria-hidden /> {t('schedules.choosePlaylist')}</TLink>}>
          {t('schedules.emptyHint')}
        </EmptyState>
      ) : (
        <ul className="grid lg:grid-cols-2 gap-3">
          {res.data!.map((s) => (
            <li key={s.id} className="card p-4">
              <div className="flex items-start gap-3">
                <span className={`grid place-items-center size-10 rounded-xl ${s.enabled ? 'bg-accent/15 text-accent' : 'bg-surface2 text-subtle'}`} aria-hidden><CalendarClock className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{s.name}</p>
                  <p className="text-xs text-muted">{s.type === 'podcast' ? t('schedules.podcastEpisodes', { count: s.max_episodes }) : t('schedules.playlist')} · {intervalLabel(s.interval_hours, t)}{s.media === 'video' && ` · ${tc('media.video')}`}</p>
                  <p className="text-xs text-subtle mt-1">{t('schedules.last', { when: s.last_run ? timeAgo(s.last_run) : t('never') })}{s.last_result && ` · ${s.last_result}`}{s.enabled && s.next_run && ` · ${t('schedules.next', { when: formatDateTime(s.next_run) })}`}</p>
                </div>
                <div className="shrink-0 -mt-3">
                  <Switch checked={s.enabled} onChange={(v) => patch(s, { enabled: v })} label={<span className="sr-only">{t('schedules.enabled')}</span>} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => run(s)}><Play className="size-3.5" aria-hidden /> {t('schedules.runNow')}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(s)}>{t('edit')}</button>
                <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setToDelete(s)}><Trash2 className="size-3.5" aria-hidden /> {t('delete')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <EditScheduleDialog schedule={editing} onClose={() => setEditing(null)} onSave={(s, c) => patch(s, c)} />
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger title={t('schedules.deleteConfirm', { name: toDelete?.name })} confirmLabel={t('delete')} onConfirm={async () => {
        if (!toDelete) return
        await deleteSchedule(toDelete.id)
        res.setData((l) => l?.filter((x) => x.id !== toDelete.id) ?? null)
        toast(t('schedules.deleted'), 'success')
      }}>
        {t('schedules.deleteBody')}
      </ConfirmDialog>
    </div>
  )
}

function EditScheduleDialog({ schedule, onClose, onSave }: { schedule: Schedule | null; onClose: () => void; onSave: (s: Schedule, c: Partial<Schedule>) => Promise<void> }) {
  const [name, setName] = useState('')
  const [hours, setHours] = useState(24)
  const [maxEp, setMaxEp] = useState(5)
  const [media, setMedia] = useState<MediaKind>('audio')
  const [busy, setBusy] = useState(false)
  const [lastId, setLastId] = useState<string | null>(null)
  const { t } = useTranslation('admin')
  if (schedule && schedule.id !== lastId) {
    setLastId(schedule.id)
    setName(schedule.name)
    setHours(schedule.interval_hours)
    setMaxEp(schedule.max_episodes)
    setMedia(schedule.media ?? 'audio')
  }
  return (
    <Dialog open={!!schedule} onClose={() => { setLastId(null); onClose() }} title={t('schedules.editTitle')}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        if (!schedule) return
        setBusy(true)
        await onSave(schedule, { name: name.trim(), interval_hours: hours, ...(schedule.type === 'podcast' ? { max_episodes: maxEp } : {}), ...(schedule.media !== undefined || media === 'video' ? { media } : {}) })
        setBusy(false)
        setLastId(null)
        onClose()
      }}>
        <div><label htmlFor="es-name" className="label">{t('schedules.folder')}</label><input id="es-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div>
          <label htmlFor="es-int" className="label">{t('schedules.frequency')}</label>
          <select id="es-int" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {INTERVALS.map((i) => <option key={i.hours} value={i.hours}>{intervalLabel(i.hours, t)}</option>)}
          </select>
        </div>
        {schedule?.type === 'podcast' && <div><label htmlFor="es-max" className="label">{t('schedules.keepEpisodes')}</label><input id="es-max" type="number" min={1} max={50} className="input" value={maxEp} onChange={(e) => setMaxEp(Number(e.target.value))} /></div>}
        {schedule?.media !== undefined && <MediaChoice id="es-media" value={media} onChange={setMedia} />}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('save')}</button>
        </div>
      </form>
    </Dialog>
  )
}

// ================= Usuarios =================

function TokenReveal({ token, user }: { token: string; user: string }) {
  const { t } = useTranslation('admin')
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('users.copyNow')} <strong className="text-fg">{t('users.notShownAgain')}</strong>. {t('users.enterIn', { user })}</p>
      <div className="flex gap-2">
        <label htmlFor="new-token" className="sr-only">{t('users.token')}</label>
        <input id="new-token" readOnly value={token} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn-primary shrink-0" onClick={async () => toast((await copyText(token)) ? t('users.tokenCopied') : t('users.copyFailed'), 'info')}><Copy className="size-4" aria-hidden /> {t('users.copy')}</button>
      </div>
    </div>
  )
}

export function UsersView() {
  const app = useApp()
  const res = useAsync(getUsersOverview, [], { enabled: app.isAdmin })
  const list = res.data?.users
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revealed, setRevealed] = useState<{ token: string; user: string } | null>(null)
  const [toDelete, setToDelete] = useState<AppUser | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const { t } = useTranslation('admin')
  useDocumentTitle(t('users.title'))

  if (!app.isAdmin) return <EmptyState icon={<Shield />} title={t('adminOnly')} />

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setCreateError(null)
    try {
      const r = await createUser(name.trim(), isAdmin)
      setCreateOpen(false)
      setRevealed({ token: r.token, user: r.user.name })
      setName('')
      setIsAdmin(false)
      res.reload()
    } catch (err) {
      setCreateError(getErrorMessage(err, t('users.createFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle eyebrow={t('users.eyebrow')} subtitle={t('users.subtitle')} actions={<button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><UserPlus className="size-4" aria-hidden /> {t('users.new')}</button>}>
        {t('users.title')}
      </PageTitle>
      {app.me?.auth_mode === 'open' && (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm mb-6">{t('users.openApiBefore')} <code>API_TOKEN</code> {t('users.openApiAfter')}</div>
      )}
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={3} /> : (list?.length ?? 0) === 0 ? (
        <EmptyState icon={<Users />} title={t('users.onlyYou')} />
      ) : (
        <ul className="divide-y divide-line/50 card">
          {list!.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 p-4">
              <span className="grid place-items-center size-10 rounded-full bg-accent/15 text-accent font-bold uppercase" aria-hidden>{u.name.slice(0, 1)}</span>
              {/* En móvil, los botones bajan a otra línea en vez de estrechar el texto */}
              <div className="min-w-0 flex-1 basis-52">
                <p className="font-semibold">{u.name} {u.is_admin && <span className="badge bg-accent/15 text-accent ml-1">{t('users.admin')}</span>} {app.me?.id === u.id && <span className="badge bg-surface2 ml-1">{t('users.you')}</span>}</p>
                <p className="text-xs text-muted">{t('users.created', { when: timeAgo(u.created_at) })} · {t('users.lastSeen', { when: u.last_seen ? timeAgo(u.last_seen) : t('never') })}</p>
                {u.usage && <p className="text-xs text-muted"><UsageLine usage={u.usage} limits={u.limits} />{!u.limits && ` · ${t('limits.none')}`}</p>}
              </div>
              {u.limits && res.data?.limit_defaults && <UserLimitsButton user={u} defaults={res.data.limit_defaults} onSaved={res.reload} />}
              <button type="button" className="btn btn-secondary btn-sm" onClick={async () => {
                try {
                  const r = await regenerateUserToken(u.id)
                  setRevealed({ token: r.token, user: u.name })
                } catch (e) {
                  toast(getErrorMessage(e), 'error')
                }
              }}><KeyRound className="size-3.5" aria-hidden /> {t('users.newToken')}</button>
              {app.me?.id !== u.id && <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setToDelete(u)}><Trash2 className="size-3.5" aria-hidden /> {t('delete')}</button>}
            </li>
          ))}
        </ul>
      )}

      {/* Multiusuario (API_TOKEN): quién puede registrarse, invitaciones y límites */}
      {res.data?.multi_user_available && res.data.registration && (
        <div className="mt-8 space-y-8">
          <div className="card p-5"><RegistrationSettings mode={res.data.registration} onChange={res.reload} /></div>
          <InvitesSection />
          {res.data.limit_defaults && <div className="card p-5"><LimitDefaults key={JSON.stringify(res.data.limit_defaults)} defaults={res.data.limit_defaults} onSaved={res.reload} /></div>}
        </div>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title={t('users.new')}>
        <form onSubmit={create} className="space-y-3">
          <div><label htmlFor="nu-name" className="label">{t('users.name')}</label><input id="nu-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoFocus /></div>
          <Switch checked={isAdmin} onChange={setIsAdmin} label={t('users.administrator')} description={t('users.administratorHint')} />
          {createError && <p role="alert" className="text-sm text-danger">{createError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>{t('cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('create')}</button>
          </div>
        </form>
      </Dialog>
      <Dialog open={!!revealed} onClose={() => setRevealed(null)} title={t('users.accessToken')}>
        {revealed && <TokenReveal token={revealed.token} user={revealed.user} />}
      </Dialog>
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger title={t('users.deleteConfirm', { name: toDelete?.name })} confirmLabel={t('users.deleteUser')} onConfirm={async () => {
        if (!toDelete) return
        await deleteUser(toDelete.id)
        res.reload()
        toast(t('users.deleted'), 'success')
      }}>
        {t('users.deleteBody')}
      </ConfirmDialog>
    </div>
  )
}
