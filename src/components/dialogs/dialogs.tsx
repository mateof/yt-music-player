import { ReactNode, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Check, ChevronDown, ListPlus, Lock, Plus, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'
import { formatDate } from '../../i18n/format'
import {
  MediaKind, Playlist, PlaylistOption, Privacy, addSongToPlaylist, createPlaylist, createSchedule, getErrorMessage, getPlaylistsContaining, removeSongFromPlaylist, runSchedule,
} from '../../services/api'
import { addTargets, type AddTarget } from '../../features/playlists/addTargets'
import { useLibraryPlaylists } from '../../features/playlists/libraryPlaylists'
import { forgetPlaylist, rememberPlaylist, useRecentPlaylist } from '../../features/playlists/recentPlaylist'
import { useApp } from '../../context/AppContext'
import { usePlayer } from '../../player/PlayerContext'
import { useJobs } from '../../context/JobsContext'
import { Cover, Dialog, Spinner, Switch } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { MediaChoice } from '../../features/video/MediaChoice'

// ================= Confirmación =================

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel, danger = false }: {
  open: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  children: ReactNode
  confirmLabel?: string
  danger?: boolean
}) {
  const { t } = useTranslation('common')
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
          <button type="button" className="btn btn-secondary" onClick={onClose} autoFocus>{t('actions.cancel')}</button>
          <button type="button" className={`btn ${danger ? 'bg-danger text-white hover:opacity-90' : 'btn-primary'}`} onClick={run} disabled={busy}>
            {busy && <Spinner className="size-4 !text-current" />} {confirmLabel ?? t('actions.confirm')}
          </button>
        </>
      }
    >
      <div className="text-sm text-muted">{children}</div>
    </Dialog>
  )
}

// ================= Añadir a playlist =================

const SEARCH_FROM = 6 // con menos playlists el buscador sobra
// Sin tildes ni mayúsculas: «cancion» encuentra «Canción»
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

export function AddToPlaylistDialog() {
  const { t } = useTranslation(['dialogs', 'common'])
  const app = useApp()
  const song = app.songToAdd
  // La lista de playlists está guardada (features/playlists): al abrir solo se pregunta a YouTube en
  // cuáles está la canción, y esa misma respuesta trae las playlists (sin portada) por si aún no hay lista
  const library = useLibraryPlaylists(!!song)
  const recent = useRecentPlaylist()
  const [options, setOptions] = useState<PlaylistOption[] | null>(null)
  const [membershipFailed, setMembershipFailed] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [membershipKnown, setMembershipKnown] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!song) return
    let alive = true
    setQuery('')
    setAdded(new Set())
    setOptions(null)
    setMembershipKnown(false)
    setMembershipFailed(false)
    // En cuáles está ya (para poder quitarla). Si falla o el servidor es antiguo, se muestran sin marcar.
    getPlaylistsContaining(song.videoId)
      .then((r) => {
        if (!alive) return
        setAdded(new Set(r.playlistIds))
        setOptions(r.playlists ?? null)
        setMembershipKnown(true)
      })
      .catch(() => { if (alive) setMembershipFailed(true) })
    return () => { alive = false }
  }, [song])

  const playlists = useMemo<AddTarget[] | null>(() => {
    const lib = library.data
    if (!lib && !options) return null
    const all = addTargets(lib, options)
    // La del atajo «Añadir a X», la primera
    const i = recent ? all.findIndex((p) => p.playlistId === recent.playlistId) : -1
    return i > 0 ? [all[i], ...all.slice(0, i), ...all.slice(i + 1)] : all
  }, [library.data, options, recent])
  const error = !playlists && library.error && membershipFailed ? library.error || t('addToPlaylist.loadError') : null
  const filtered = useMemo(() => {
    const q = fold(query)
    if (!playlists || !q) return playlists
    const words = q.split(/\s+/)
    return playlists.filter((p) => { const title = fold(p.title); return words.every((w) => title.includes(w)) })
  }, [playlists, query])

  const addable = filtered?.filter((p) => p.canAdd)
  const locked = filtered?.filter((p) => !p.canAdd)

  if (!song) return <Dialog open={false} onClose={app.closeAddToPlaylist} title="">{null}</Dialog>

  const describe = (p: AddTarget) => [
    p.owned === true ? t('addToPlaylist.mine') : p.owned === false ? (p.author ? t('addToPlaylist.by', { author: p.author }) : t('addToPlaylist.notMine')) : null,
    p.owned === false && p.canAdd ? t('addToPlaylist.canAdd') : null,
    typeof p.trackCount === 'number' ? t('songs', { count: p.trackCount }) : null,
  ].filter(Boolean).join(' · ')

  // Tocar una playlist ya marcada la deshace (p. ej. si se pulsó la que no era)
  const toggle = async (p: Playlist) => {
    const remove = added.has(p.playlistId)
    setAdding(p.playlistId)
    try {
      if (remove) {
        // El servidor busca la entrada (setVideoId) de la canción en la playlist
        await removeSongFromPlaylist(p.playlistId, song.videoId)
        forgetPlaylist(p.playlistId)
        setAdded((s) => { const n = new Set(s); n.delete(p.playlistId); return n })
        toast(t('addToPlaylist.removed', { title: p.title }), 'success')
      } else {
        await addSongToPlaylist(p.playlistId, song.videoId)
        rememberPlaylist(p.playlistId, p.title)
        setAdded((s) => new Set(s).add(p.playlistId))
        toast(t('addToPlaylist.added', { title: p.title }), 'success')
      }
    } catch (e) {
      toast(getErrorMessage(e, t(remove ? 'addToPlaylist.removeError' : 'addToPlaylist.addError')), 'error')
    } finally {
      setAdding(null)
    }
  }

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    setCreating(true)
    try {
      const r = await createPlaylist(newTitle.trim(), '', privacy, [song.videoId])
      if (r.playlist?.playlistId) rememberPlaylist(r.playlist.playlistId, newTitle.trim())
      toast(t('addToPlaylist.created', { title: newTitle.trim() }), 'success')
      setNewTitle('')
      app.closeAddToPlaylist()
    } catch (err) {
      toast(getErrorMessage(err, t('createError')), 'error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={!!song} onClose={app.closeAddToPlaylist} title={t('addToPlaylist.title')} description={`${song.title} · ${song.artist}`}>
      <form onSubmit={create} className="flex gap-2 mb-4">
        <label htmlFor="new-pl" className="sr-only">{t('addToPlaylist.new')}</label>
        <input id="new-pl" className="input" placeholder={t('addToPlaylist.newPlaceholder')} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={150} />
        <label htmlFor="new-pl-privacy" className="sr-only">{t('privacy.label')}</label>
        <select id="new-pl-privacy" className="input w-auto" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
          <option value="PRIVATE">{t('privacy.PRIVATE')}</option>
          <option value="UNLISTED">{t('privacy.UNLISTED')}</option>
          <option value="PUBLIC">{t('privacy.PUBLIC')}</option>
        </select>
        <button type="submit" className="btn btn-primary shrink-0" disabled={creating || !newTitle.trim()}>
          {creating ? <Spinner className="size-4 !text-on-accent" /> : <Plus className="size-4" aria-hidden />} {t('addToPlaylist.create')}
        </button>
      </form>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {!playlists && !error && <div className="grid place-items-center py-8"><Spinner /></div>}
      {playlists && membershipKnown && (
        <p className="text-xs text-muted mb-2" aria-live="polite">
          {added.size ? t('addToPlaylist.inPlaylists', { count: added.size }) : t('addToPlaylist.inNone')}
        </p>
      )}
      {playlists && playlists.length >= SEARCH_FROM && (
        // Fijo arriba al desplazarse por una lista larga
        <div className="sticky -top-px z-10 bg-elevated pt-px pb-2">
          <label htmlFor="pl-filter" className="sr-only">{t('addToPlaylist.filter')}</label>
          <div className="relative">
          <Search className="size-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
          <input
            id="pl-filter"
            type="search"
            className="input pl-9"
            placeholder={t('addToPlaylist.filterPlaceholder', { count: playlists.length })}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Escape con texto solo borra el filtro; con el campo vacío cierra el diálogo como siempre
              if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); setQuery('') }
            }}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          </div>
        </div>
      )}
      {filtered && filtered.length === 0 && query.trim() && (
        <div className="py-6 text-center text-sm text-muted">
          <p>{t('addToPlaylist.noMatch', { query: query.trim() })}</p>
          <button
            type="button"
            className="btn btn-secondary mt-3"
            onClick={() => { setNewTitle(query.trim().slice(0, 150)); document.getElementById('new-pl')?.focus() }}
          >
            <Plus className="size-4" aria-hidden /> {t('addToPlaylist.createNamed', { title: query.trim() })}
          </button>
        </div>
      )}
      {addable && addable.length > 0 && (
        <ul className="space-y-1">
          {addable.map((p) => {
            const done = added.has(p.playlistId)
            return (
              <li key={p.playlistId}>
                <button
                  type="button"
                  className="group w-full flex items-center gap-3 rounded-xl p-2 hover:bg-surface2 text-left"
                  onClick={() => toggle(p)}
                  disabled={adding !== null}
                  aria-pressed={done}
                  title={done ? t('addToPlaylist.undo') : undefined}
                >
                  <Cover src={p.thumbnail} size={44} className="size-11" />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.title}</span>
                    <span className="block truncate text-xs text-muted">{describe(p)}</span>
                    {done && <span className="block text-xs text-success">{t('addToPlaylist.doneUndo')}</span>}
                  </span>
                  {adding === p.playlistId ? (
                    <Spinner className="size-4" />
                  ) : done ? (
                    <>
                      <Check className="size-5 text-success [@media(hover:hover)]:group-hover:hidden" aria-hidden />
                      <X className="size-5 text-danger hidden [@media(hover:hover)]:group-hover:block" aria-hidden />
                    </>
                  ) : (
                    <ListPlus className="size-5 text-muted" aria-hidden />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {locked && locked.length > 0 && (
        <details className="group/locked mt-3 border-t border-line/60 pt-2" open={!!query.trim() || undefined}>
          <summary className="flex cursor-pointer items-center gap-2 rounded-xl p-2 text-sm font-medium text-muted hover:bg-surface2 list-none [&::-webkit-details-marker]:hidden">
            <Lock className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">{t('addToPlaylist.locked', { count: locked.length })}</span>
            <ChevronDown className="size-4 shrink-0 transition-transform group-open/locked:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-1 space-y-1">
            {locked.map((p) => (
              <li key={p.playlistId} className="flex items-center gap-3 p-2">
                <Cover src={p.thumbnail} size={44} className="size-11 opacity-60" />
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-semibold text-muted">{p.title}</span>
                  <span className="block truncate text-xs text-muted">{describe(p)}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Dialog>
  )
}

// ================= Guardar cola como playlist =================

export function SaveQueueDialog() {
  const { t } = useTranslation(['dialogs', 'common'])
  const app = useApp()
  const player = usePlayer()
  const [title, setTitle] = useState('')
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [busy, setBusy] = useState(false)
  const ids = player.queue.items.filter((i) => i.kind === 'remote').map((i) => (i.kind === 'remote' ? i.song.videoId : ''))

  useEffect(() => {
    if (app.saveQueueOpen) setTitle(t('saveQueue.defaultName', { date: formatDate(new Date(), { dateStyle: 'short' }) }))
  }, [app.saveQueueOpen, t])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!app.isAuthenticated) {
      app.setSaveQueueOpen(false)
      app.requestLogin()
      return
    }
    setBusy(true)
    try {
      await createPlaylist(title.trim(), t('saveQueue.description'), privacy, ids)
      toast(t('saveQueue.created', { title: title.trim(), count: ids.length }), 'success')
      app.setSaveQueueOpen(false)
    } catch (err) {
      toast(getErrorMessage(err, t('createError')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={app.saveQueueOpen} onClose={() => app.setSaveQueueOpen(false)} title={t('saveQueue.title')} description={t('saveQueue.subtitle', { count: ids.length })}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="sq-title" className="label">{t('saveQueue.name')}</label>
          <input id="sq-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} autoFocus />
        </div>
        <div>
          <label htmlFor="sq-privacy" className="label">{t('privacy.label')}</label>
          <select id="sq-privacy" className="input" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
            <option value="PRIVATE">{t('privacy.PRIVATE')}</option>
            <option value="UNLISTED">{t('privacy.UNLISTED')}</option>
            <option value="PUBLIC">{t('privacy.PUBLIC')}</option>
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => app.setSaveQueueOpen(false)}>{t('common:actions.cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim() || ids.length === 0}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('common:actions.save')}</button>
        </div>
      </form>
    </Dialog>
  )
}

// ================= Nueva programación =================

/** Frecuencias de programación; `label` se traduce al leerla (idioma activo). */
export const INTERVALS: Array<{ hours: number; readonly label: string }> = [1, 6, 12, 24, 72, 168].map((hours) => ({
  hours,
  get label() {
    return i18n.t(`dialogs:schedule.intervals.h${hours as 1 | 6 | 12 | 24 | 72 | 168}`)
  },
}))

export function ScheduleDialog() {
  const { t } = useTranslation(['dialogs', 'common'])
  const app = useApp()
  const jobs = useJobs()
  const draft = app.scheduleDraft
  const [name, setName] = useState('')
  const [hours, setHours] = useState(24)
  const [maxEpisodes, setMaxEpisodes] = useState(5)
  const [runNow, setRunNow] = useState(true)
  const [media, setMedia] = useState<MediaKind>('audio')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!draft) return
    setMedia('audio')
    setName(draft.name)
    setHours(draft.interval_hours ?? 24)
    setMaxEpisodes(draft.max_episodes ?? 5)
  }, [draft])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft) return
    setBusy(true)
    try {
      const s = await createSchedule({ type: draft.type, source_id: draft.source_id, name: name.trim(), interval_hours: hours, enabled: true, ...(draft.type === 'podcast' ? { max_episodes: maxEpisodes } : {}), ...(media === 'video' ? { media } : {}) })
      toast(t('schedule.created', { name: s.name }), 'success')
      if (runNow) {
        const r = await runSchedule(s.id)
        jobs.trackJob(r.job_id)
      }
      app.closeScheduleDraft()
    } catch (err) {
      toast(getErrorMessage(err, t('schedule.createError')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!draft}
      onClose={app.closeScheduleDraft}
      title={t('schedule.title')}
      description={draft?.type === 'podcast' ? t('schedule.descPodcast') : t('schedule.descPlaylist')}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="sch-name" className="label">{t('schedule.folder')}</label>
          <input id="sch-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </div>
        <div>
          <label htmlFor="sch-int" className="label">{t('schedule.frequency')}</label>
          <select id="sch-int" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {INTERVALS.map((i) => <option key={i.hours} value={i.hours}>{i.label}</option>)}
          </select>
        </div>
        {draft?.type === 'podcast' && (
          <div>
            <label htmlFor="sch-max" className="label">{t('schedule.maxEpisodes')}</label>
            <input id="sch-max" type="number" min={1} max={50} className="input" value={maxEpisodes} onChange={(e) => setMaxEpisodes(Number(e.target.value))} />
          </div>
        )}
        <MediaChoice id="sch-media" value={media} onChange={setMedia} />
        <Switch checked={runNow} onChange={setRunNow} label={t('schedule.runNow')} description={t('schedule.runNowDesc')} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={app.closeScheduleDraft}>{t('common:actions.cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? <Spinner className="size-4 !text-on-accent" /> : <CalendarClock className="size-4" aria-hidden />} {t('schedule.submit')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
