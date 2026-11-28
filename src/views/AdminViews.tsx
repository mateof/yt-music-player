import { useState } from 'react'
import { CalendarClock, Copy, KeyRound, Play, Plus, Shield, Trash2, UserPlus, Users } from 'lucide-react'
import {
  AppUser, Schedule, createUser, deleteSchedule, deleteUser, getErrorMessage, getSchedules, getUsers, regenerateUserToken, runSchedule, updateSchedule, timeAgo,
} from '../services/api'
import { useApp } from '../context/AppContext'
import { useJobs } from '../context/JobsContext'
import { useAsync } from '../ui/useAsync'
import { Dialog, EmptyState, ErrorBox, PageTitle, SkeletonRows, Spinner, Switch, copyText } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { toast } from '../ui/toast'
import { ConfirmDialog, INTERVALS } from '../components/dialogs/dialogs'

function intervalLabel(h: number): string {
  return INTERVALS.find((i) => i.hours === h)?.label ?? `Cada ${h} h`
}

// ================= Programaciones =================

export function SchedulesView() {
  const app = useApp()
  const jobs = useJobs()
  const res = useAsync(getSchedules, [])
  const [toDelete, setToDelete] = useState<Schedule | null>(null)
  const [editing, setEditing] = useState<Schedule | null>(null)

  const patch = async (s: Schedule, changes: Partial<Schedule>) => {
    try {
      const updated = await updateSchedule(s.id, changes)
      res.setData((list) => list?.map((x) => (x.id === s.id ? updated : x)) ?? null)
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo actualizar'), 'error')
    }
  }

  const run = async (s: Schedule) => {
    try {
      const r = await runSchedule(s.id)
      jobs.trackJob(r.job_id)
      toast(`"${s.name}" en marcha`, 'success')
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo ejecutar'), 'error')
    }
  }

  if (!app.isAdmin) return <EmptyState icon={<Shield />} title="Solo para administradores" />

  return (
    <div>
      <PageTitle eyebrow="Automatización" subtitle="Descargas periódicas de playlists y podcasts al servidor. Crea nuevas con el botón &quot;Programar&quot; de una playlist o podcast.">Programaciones</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={4} /> : (res.data?.length ?? 0) === 0 ? (
        <EmptyState icon={<CalendarClock />} title="Sin programaciones" action={<TLink to="/library" className="btn btn-primary"><Plus className="size-4" aria-hidden /> Elegir una playlist</TLink>}>
          Abre una playlist o un podcast y pulsa "Programar" para descargar lo nuevo automáticamente.
        </EmptyState>
      ) : (
        <ul className="grid lg:grid-cols-2 gap-3">
          {res.data!.map((s) => (
            <li key={s.id} className="card p-4">
              <div className="flex items-start gap-3">
                <span className={`grid place-items-center size-10 rounded-xl ${s.enabled ? 'bg-accent/15 text-accent' : 'bg-surface2 text-subtle'}`} aria-hidden><CalendarClock className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{s.name}</p>
                  <p className="text-xs text-muted">{s.type === 'podcast' ? `Podcast · ${s.max_episodes} últimos episodios` : 'Playlist'} · {intervalLabel(s.interval_hours)}</p>
                  <p className="text-xs text-subtle mt-1">Última: {s.last_run ? timeAgo(s.last_run) : 'nunca'}{s.last_result && ` · ${s.last_result}`}{s.enabled && s.next_run && ` · Próxima: ${new Date(s.next_run).toLocaleString('es')}`}</p>
                </div>
                <div className="shrink-0 -mt-3">
                  <Switch checked={s.enabled} onChange={(v) => patch(s, { enabled: v })} label={<span className="sr-only">Activa</span>} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => run(s)}><Play className="size-3.5" aria-hidden /> Ejecutar ahora</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(s)}>Editar</button>
                <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setToDelete(s)}><Trash2 className="size-3.5" aria-hidden /> Borrar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <EditScheduleDialog schedule={editing} onClose={() => setEditing(null)} onSave={(s, c) => patch(s, c)} />
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger title={`¿Borrar "${toDelete?.name}"?`} confirmLabel="Borrar" onConfirm={async () => {
        if (!toDelete) return
        await deleteSchedule(toDelete.id)
        res.setData((l) => l?.filter((x) => x.id !== toDelete.id) ?? null)
        toast('Programación borrada', 'success')
      }}>
        Dejará de ejecutarse. Los archivos ya descargados se mantienen en el servidor.
      </ConfirmDialog>
    </div>
  )
}

function EditScheduleDialog({ schedule, onClose, onSave }: { schedule: Schedule | null; onClose: () => void; onSave: (s: Schedule, c: Partial<Schedule>) => Promise<void> }) {
  const [name, setName] = useState('')
  const [hours, setHours] = useState(24)
  const [maxEp, setMaxEp] = useState(5)
  const [busy, setBusy] = useState(false)
  const [lastId, setLastId] = useState<string | null>(null)
  if (schedule && schedule.id !== lastId) {
    setLastId(schedule.id)
    setName(schedule.name)
    setHours(schedule.interval_hours)
    setMaxEp(schedule.max_episodes)
  }
  return (
    <Dialog open={!!schedule} onClose={() => { setLastId(null); onClose() }} title="Editar programación">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        if (!schedule) return
        setBusy(true)
        await onSave(schedule, { name: name.trim(), interval_hours: hours, ...(schedule.type === 'podcast' ? { max_episodes: maxEp } : {}) })
        setBusy(false)
        setLastId(null)
        onClose()
      }}>
        <div><label htmlFor="es-name" className="label">Carpeta</label><input id="es-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div>
          <label htmlFor="es-int" className="label">Frecuencia</label>
          <select id="es-int" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {INTERVALS.map((i) => <option key={i.hours} value={i.hours}>{i.label}</option>)}
          </select>
        </div>
        {schedule?.type === 'podcast' && <div><label htmlFor="es-max" className="label">Episodios a mantener</label><input id="es-max" type="number" min={1} max={50} className="input" value={maxEp} onChange={(e) => setMaxEp(Number(e.target.value))} /></div>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} Guardar</button>
        </div>
      </form>
    </Dialog>
  )
}

// ================= Usuarios =================

function TokenReveal({ token, user }: { token: string; user: string }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Copia este token ahora: <strong className="text-fg">no se volverá a mostrar</strong>. {user} debe introducirlo en Ajustes → Conexión → Token de acceso.</p>
      <div className="flex gap-2">
        <label htmlFor="new-token" className="sr-only">Token</label>
        <input id="new-token" readOnly value={token} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn-primary shrink-0" onClick={async () => toast((await copyText(token)) ? 'Token copiado' : 'No se pudo copiar', 'info')}><Copy className="size-4" aria-hidden /> Copiar</button>
      </div>
    </div>
  )
}

export function UsersView() {
  const app = useApp()
  const res = useAsync(getUsers, [], { enabled: app.isAdmin })
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revealed, setRevealed] = useState<{ token: string; user: string } | null>(null)
  const [toDelete, setToDelete] = useState<AppUser | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)

  if (!app.isAdmin) return <EmptyState icon={<Shield />} title="Solo para administradores" />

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
      setCreateError(getErrorMessage(err, 'No se pudo crear el usuario'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle eyebrow="Administración" subtitle="Cada usuario tiene su token, su sesión de YouTube Music, su historial y su scrobbling. Las descargas del servidor son compartidas." actions={<button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><UserPlus className="size-4" aria-hidden /> Nuevo usuario</button>}>
        Usuarios
      </PageTitle>
      {app.me?.auth_mode === 'open' && (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm mb-6">La API está abierta (sin API_TOKEN). Para crear usuarios define <code>API_TOKEN</code> en el servidor; ese token será el del administrador.</div>
      )}
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={3} /> : (res.data?.length ?? 0) === 0 ? (
        <EmptyState icon={<Users />} title="Solo estás tú" />
      ) : (
        <ul className="divide-y divide-line/50 card">
          {res.data!.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 p-4">
              <span className="grid place-items-center size-10 rounded-full bg-accent/15 text-accent font-bold uppercase" aria-hidden>{u.name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{u.name} {u.is_admin && <span className="badge bg-accent/15 text-accent ml-1">Admin</span>} {app.me?.id === u.id && <span className="badge bg-surface2 ml-1">Tú</span>}</p>
                <p className="text-xs text-muted">Creado {timeAgo(u.created_at)} · Última actividad {u.last_seen ? timeAgo(u.last_seen) : 'nunca'}</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={async () => {
                try {
                  const r = await regenerateUserToken(u.id)
                  setRevealed({ token: r.token, user: u.name })
                } catch (e) {
                  toast(getErrorMessage(e), 'error')
                }
              }}><KeyRound className="size-3.5" aria-hidden /> Nuevo token</button>
              {app.me?.id !== u.id && <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setToDelete(u)}><Trash2 className="size-3.5" aria-hidden /> Borrar</button>}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Nuevo usuario">
        <form onSubmit={create} className="space-y-3">
          <div><label htmlFor="nu-name" className="label">Nombre</label><input id="nu-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoFocus /></div>
          <Switch checked={isAdmin} onChange={setIsAdmin} label="Administrador" description="Puede gestionar usuarios, programaciones y ajustes del servidor." />
          {createError && <p role="alert" className="text-sm text-danger">{createError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{busy && <Spinner className="size-4 !text-on-accent" />} Crear</button>
          </div>
        </form>
      </Dialog>
      <Dialog open={!!revealed} onClose={() => setRevealed(null)} title="Token de acceso">
        {revealed && <TokenReveal token={revealed.token} user={revealed.user} />}
      </Dialog>
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger title={`¿Borrar a ${toDelete?.name}?`} confirmLabel="Borrar usuario" onConfirm={async () => {
        if (!toDelete) return
        await deleteUser(toDelete.id)
        res.reload()
        toast('Usuario borrado', 'success')
      }}>
        Su token dejará de funcionar y se borrarán su historial y su sesión de YouTube Music.
      </ConfirmDialog>
    </div>
  )
}
