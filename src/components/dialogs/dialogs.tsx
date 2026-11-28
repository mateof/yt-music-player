import { ReactNode, useEffect, useState } from 'react'
import { CalendarClock, Check, ListPlus, Plus } from 'lucide-react'
import {
  Playlist, Privacy, addSongToPlaylist, createPlaylist, createSchedule, getErrorMessage, getLibraryPlaylists, runSchedule,
} from '../../services/api'
import { useApp } from '../../context/AppContext'
import { usePlayer } from '../../player/PlayerContext'
import { useJobs } from '../../context/JobsContext'
import { Cover, Dialog, Spinner, Switch } from '../../ui/primitives'
import { toast } from '../../ui/toast'

// ================= Confirmación =================

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirmar', danger = false }: {
  open: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  children: ReactNode
  confirmLabel?: string
  danger?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      sheet={false}
      footer={
        <>
          {/* La acción segura recibe el foco inicial */}
          <button type="button" className="btn btn-secondary" onClick={onClose} autoFocus>Cancelar</button>
          <button type="button" className={`btn ${danger ? 'bg-danger text-white hover:opacity-90' : 'btn-primary'}`} onClick={run} disabled={busy}>
            {busy && <Spinner className="size-4 !text-current" />} {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm text-muted">{children}</div>
    </Dialog>
  )
}

// ================= Añadir a playlist =================

export function AddToPlaylistDialog() {
  const app = useApp()
  const song = app.songToAdd
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [newTitle, setNewTitle] = useState('')
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!song) return
    setAdded(new Set())
    setError(null)
    getLibraryPlaylists()
      .then((p) => setPlaylists(p.filter((x) => x.playlistId && x.playlistId !== 'LM' && x.playlistId !== 'SE')))
      .catch((e) => setError(getErrorMessage(e, 'No se pudieron cargar tus playlists')))
  }, [song])

  if (!song) return <Dialog open={false} onClose={app.closeAddToPlaylist} title="">{null}</Dialog>

  const add = async (p: Playlist) => {
    setAdding(p.playlistId)
    try {
      await addSongToPlaylist(p.playlistId, song.videoId)
      setAdded((s) => new Set(s).add(p.playlistId))
      toast(`Añadida a "${p.title}"`, 'success')
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo añadir la canción'), 'error')
    } finally {
      setAdding(null)
    }
  }

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    setCreating(true)
    try {
      await createPlaylist(newTitle.trim(), '', privacy, [song.videoId])
      toast(`Playlist "${newTitle.trim()}" creada con la canción`, 'success')
      setNewTitle('')
      app.closeAddToPlaylist()
    } catch (err) {
      toast(getErrorMessage(err, 'No se pudo crear la playlist'), 'error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={!!song} onClose={app.closeAddToPlaylist} title="Añadir a playlist" description={`${song.title} · ${song.artist}`}>
      <form onSubmit={create} className="flex gap-2 mb-4">
        <label htmlFor="new-pl" className="sr-only">Nueva playlist</label>
        <input id="new-pl" className="input" placeholder="Nueva playlist…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={150} />
        <label htmlFor="new-pl-privacy" className="sr-only">Privacidad</label>
        <select id="new-pl-privacy" className="input w-auto" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
          <option value="PRIVATE">Privada</option>
          <option value="UNLISTED">Oculta</option>
          <option value="PUBLIC">Pública</option>
        </select>
        <button type="submit" className="btn btn-primary shrink-0" disabled={creating || !newTitle.trim()}>
          {creating ? <Spinner className="size-4 !text-on-accent" /> : <Plus className="size-4" aria-hidden />} Crear
        </button>
      </form>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {!playlists && !error && <div className="grid place-items-center py-8"><Spinner /></div>}
      {playlists && (
        <ul className="space-y-1">
          {playlists.map((p) => {
            const done = added.has(p.playlistId)
            return (
              <li key={p.playlistId}>
                <button type="button" className="w-full flex items-center gap-3 rounded-xl p-2 hover:bg-surface2 text-left" onClick={() => add(p)} disabled={adding !== null || done}>
                  <Cover src={p.thumbnail} size={44} className="size-11" />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.title}</span>
                    <span className="block text-xs text-muted">{p.trackCount} canciones</span>
                  </span>
                  {adding === p.playlistId ? <Spinner className="size-4" /> : done ? <Check className="size-5 text-success" aria-label="Añadida" /> : <ListPlus className="size-5 text-muted" aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}

// ================= Guardar cola como playlist =================

export function SaveQueueDialog() {
  const app = useApp()
  const player = usePlayer()
  const [title, setTitle] = useState('')
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [busy, setBusy] = useState(false)
  const ids = player.queue.items.filter((i) => i.kind === 'remote').map((i) => (i.kind === 'remote' ? i.song.videoId : ''))

  useEffect(() => {
    if (app.saveQueueOpen) setTitle(`Cola del ${new Date().toLocaleDateString('es')}`)
  }, [app.saveQueueOpen])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!app.isAuthenticated) {
      app.setSaveQueueOpen(false)
      app.requestLogin()
      return
    }
    setBusy(true)
    try {
      await createPlaylist(title.trim(), 'Creada desde la cola de YT Music Player', privacy, ids)
      toast(`Playlist "${title.trim()}" creada con ${ids.length} canciones`, 'success')
      app.setSaveQueueOpen(false)
    } catch (err) {
      toast(getErrorMessage(err, 'No se pudo crear la playlist'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={app.saveQueueOpen} onClose={() => app.setSaveQueueOpen(false)} title="Guardar cola como playlist" description={`${ids.length} canciones de YouTube Music (las pistas locales no se incluyen).`}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="sq-title" className="label">Nombre</label>
          <input id="sq-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} autoFocus />
        </div>
        <div>
          <label htmlFor="sq-privacy" className="label">Privacidad</label>
          <select id="sq-privacy" className="input" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
            <option value="PRIVATE">Privada</option>
            <option value="UNLISTED">Oculta</option>
            <option value="PUBLIC">Pública</option>
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => app.setSaveQueueOpen(false)}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim() || ids.length === 0}>{busy && <Spinner className="size-4 !text-on-accent" />} Guardar</button>
        </div>
      </form>
    </Dialog>
  )
}

// ================= Nueva programación =================

export const INTERVALS: Array<{ hours: number; label: string }> = [
  { hours: 1, label: 'Cada hora' },
  { hours: 6, label: 'Cada 6 horas' },
  { hours: 12, label: 'Cada 12 horas' },
  { hours: 24, label: 'Cada día' },
  { hours: 72, label: 'Cada 3 días' },
  { hours: 168, label: 'Cada semana' },
]

export function ScheduleDialog() {
  const app = useApp()
  const jobs = useJobs()
  const draft = app.scheduleDraft
  const [name, setName] = useState('')
  const [hours, setHours] = useState(24)
  const [maxEpisodes, setMaxEpisodes] = useState(5)
  const [runNow, setRunNow] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!draft) return
    setName(draft.name)
    setHours(draft.interval_hours ?? 24)
    setMaxEpisodes(draft.max_episodes ?? 5)
  }, [draft])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft) return
    setBusy(true)
    try {
      const s = await createSchedule({ type: draft.type, source_id: draft.source_id, name: name.trim(), interval_hours: hours, enabled: true, ...(draft.type === 'podcast' ? { max_episodes: maxEpisodes } : {}) })
      toast(`Programación creada: "${s.name}"`, 'success')
      if (runNow) {
        const r = await runSchedule(s.id)
        jobs.trackJob(r.job_id)
      }
      app.closeScheduleDraft()
    } catch (err) {
      toast(getErrorMessage(err, 'No se pudo crear la programación'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!draft}
      onClose={app.closeScheduleDraft}
      title="Programar descargas"
      description={draft?.type === 'podcast' ? 'Descarga automáticamente los episodios nuevos al servidor.' : 'Descarga automáticamente las canciones nuevas de esta playlist al servidor.'}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="sch-name" className="label">Carpeta en el servidor</label>
          <input id="sch-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </div>
        <div>
          <label htmlFor="sch-int" className="label">Frecuencia</label>
          <select id="sch-int" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {INTERVALS.map((i) => <option key={i.hours} value={i.hours}>{i.label}</option>)}
          </select>
        </div>
        {draft?.type === 'podcast' && (
          <div>
            <label htmlFor="sch-max" className="label">Episodios más recientes a mantener</label>
            <input id="sch-max" type="number" min={1} max={50} className="input" value={maxEpisodes} onChange={(e) => setMaxEpisodes(Number(e.target.value))} />
          </div>
        )}
        <Switch checked={runNow} onChange={setRunNow} label="Ejecutar ahora" description="Lanza la primera descarga inmediatamente." />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={app.closeScheduleDraft}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? <Spinner className="size-4 !text-on-accent" /> : <CalendarClock className="size-4" aria-hidden />} Programar
          </button>
        </div>
      </form>
    </Dialog>
  )
}
