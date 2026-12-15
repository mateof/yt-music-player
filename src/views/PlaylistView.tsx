import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarClock, CloudDownload, GripVertical, Music, Pencil, Play, RefreshCw, Shuffle, Trash2, Video, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  MediaKind, PlaylistDetail, Privacy, Song, addSongToPlaylist, deletePlaylist, downloadPlaylistToServer, editPlaylist, getErrorMessage, getLikedSongs,
  getPlaylistDetail, hiResThumb, isOfflineSupported, movePlaylistItem, removeSongFromPlaylist, saveSongOffline, syncPlaylistToServer, formatTime,
} from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useApp } from '../context/AppContext'
import { useJobs } from '../context/JobsContext'
import { Cover, Dialog, ErrorBox, Menu, MenuItem, SkeletonHero, SkeletonRows, Spinner } from '../ui/primitives'
import { useTransitionNavigate } from '../ui/navigation'
import { toast } from '../ui/toast'
import { RemoveFromListItem, SongDuration, SongRow, totalDuration } from '../components/music'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { RelatedSongs } from '../components/RelatedSongs'
import { replaceLiked } from '../features/likes/likedSongs'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { useProgressiveCount } from '../ui/useProgressiveCount'
import { useLibraryPlaylists } from '../features/playlists/libraryPlaylists'
import { SavePlaylistButton } from '../features/playlists/SavePlaylistButton'

const LIKED_ID = 'LM'

interface Props {
  /** Playlist de la biblioteca del usuario (permite editar/reordenar/quitar) */
  owned?: boolean
  liked?: boolean
}

export function PlaylistView({ owned = false, liked = false }: Props) {
  const { playlistId: rawId } = useParams<{ playlistId: string }>()
  const playlistId = liked ? LIKED_ID : rawId ?? ''
  const player = usePlayer()
  const app = useApp()
  const jobs = useJobs()
  const go = useTransitionNavigate()
  const [data, setData] = useState<PlaylistDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingAll, setLoadingAll] = useState(false)
  const [reorder, setReorder] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [savingOffline, setSavingOffline] = useState<{ done: number; total: number } | null>(null)
  const [announce, setAnnounce] = useState('')
  const loadSeq = useRef(0)
  const { t: tc } = useTranslation('common')
  const { t } = useTranslation('playlist')
  useDocumentTitle(data?.title)

  const load = async () => {
    const seq = ++loadSeq.current
    setError(null)
    try {
      if (liked) {
        // Primero 100 para mostrar algo rápido, luego el resto en segundo plano
        const first = await getLikedSongs(100)
        if (seq !== loadSeq.current) return
        setData({ playlistId: LIKED_ID, title: first.title, description: '', trackCount: first.trackCount, thumbnail: first.tracks[0]?.thumbnail ?? null, tracks: first.tracks })
        if (first.trackCount <= first.tracks.length) replaceLiked(first.tracks.map((s) => s.videoId))
        if (first.trackCount > first.tracks.length) {
          setLoadingAll(true)
          const all = await getLikedSongs(5000)
          if (seq !== loadSeq.current) return
          setData((d) => d && { ...d, trackCount: all.trackCount, tracks: all.tracks })
          replaceLiked(all.tracks.map((s) => s.videoId))
          setLoadingAll(false)
        }
      } else {
        const d = await getPlaylistDetail(playlistId)
        if (seq !== loadSeq.current) return
        setData(d)
      }
    } catch (e) {
      if (seq === loadSeq.current) setError(getErrorMessage(e, t('loadFailed')))
      setLoadingAll(false)
    }
  }

  useEffect(() => {
    setData(null)
    setReorder(false)
    load()
  }, [playlistId]) // eslint-disable-line react-hooks/exhaustive-deps

  const tracks = useMemo(() => data?.tracks ?? [], [data])
  // Las primeras filas ya; el resto por tandas (no bloquea la entrada en playlists enormes)
  const shownTracks = useProgressiveCount(tracks.length)
  // Desde la biblioteca también se abren playlists de otros guardadas: esas no se editan
  const library = useLibraryPlaylists(owned && !liked)
  const isMine = library.data?.find((p) => p.playlistId === playlistId)?.owned !== false
  const canEdit = owned && !liked && isMine
  const canReorder = canEdit && tracks.every((t) => t.setVideoId)
  const duration = useMemo(() => totalDuration(tracks), [tracks])

  const runningJob = jobs.jobs.find((j) => (j.status === 'running' || j.status === 'queued') && j.playlist_name === data?.title)

  const downloadAll = async (media: MediaKind = 'audio') => {
    if (!data) return
    try {
      const r = await downloadPlaylistToServer(data.title, tracks.filter((t) => t.videoId).map((t) => ({ videoId: t.videoId, title: t.title, artist: t.artist })), media)
      jobs.trackJob(r.job_id)
      toast(t('downloadQueued', { title: data.title }), 'success', { action: { label: t('view'), onClick: () => go('/downloads') } })
    } catch (e) {
      toast(getErrorMessage(e, t('downloadFailed')), 'error')
    }
  }

  const sync = async () => {
    if (!data) return
    try {
      const r = await syncPlaylistToServer(playlistId, data.title)
      jobs.trackJob(r.job_id)
      toast(t('syncing', { title: data.title }), 'success')
    } catch (e) {
      toast(getErrorMessage(e, t('syncFailed')), 'error')
    }
  }

  const saveAllOffline = async () => {
    const list = tracks.filter((t) => t.videoId)
    setSavingOffline({ done: 0, total: list.length })
    let failed = 0
    for (let i = 0; i < list.length; i++) {
      try {
        await saveSongOffline(list[i])
      } catch {
        failed++
      }
      setSavingOffline({ done: i + 1, total: list.length })
    }
    setSavingOffline(null)
    toast(failed ? t('offlinePartial', { saved: list.length - failed, total: list.length, failed }) : t('offlineDone', { count: list.length }), failed ? 'error' : 'success')
  }

  const remove = async (song: Song, index: number) => {
    if (!data) return
    const before = data.tracks
    setData({ ...data, tracks: before.filter((_, i) => i !== index), trackCount: data.trackCount - 1 })
    try {
      await removeSongFromPlaylist(playlistId, song.videoId, song.setVideoId)
      toast(t('removed', { title: song.title }), 'success')
    } catch (e) {
      setData({ ...data, tracks: before })
      toast(getErrorMessage(e, t('removeFailed')), 'error')
    }
  }

  /** Añade una relacionada al final de la lista y recarga (para tener su setVideoId). */
  const addRelated = async (song: Song): Promise<boolean> => {
    try {
      await addSongToPlaylist(playlistId, song.videoId)
      setData((d) => d && { ...d, tracks: [...d.tracks, song], trackCount: d.trackCount + 1 })
      toast(t('related.added', { title: song.title }), 'success')
      load()
      return true
    } catch (e) {
      toast(getErrorMessage(e, t('related.addFailed')), 'error')
      return false
    }
  }

  /** Mueve en la UI (optimista) y en YouTube Music. */
  const moveTrack = async (from: number, to: number) => {
    if (!data || to < 0 || to >= tracks.length || from === to) return
    const before = tracks
    const next = tracks.slice()
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    setData({ ...data, tracks: next })
    setAnnounce('')
    window.setTimeout(() => setAnnounce(t('movedTo', { title: item.title, position: to + 1 })), 120)
    const beforeItem = next[to + 1]
    try {
      await movePlaylistItem(playlistId, item.setVideoId!, beforeItem?.setVideoId ?? null)
    } catch (e) {
      setData({ ...data, tracks: before })
      toast(getErrorMessage(e, t('reorderFailed')), 'error')
    }
  }

  if (error) return <ErrorBox onRetry={load}>{error}</ErrorBox>
  if (!data) return <><SkeletonHero /><SkeletonRows count={10} /></>

  const cover = hiResThumb(data.thumbnail ?? tracks[0]?.thumbnail, 480)

  return (
    <div>
      {/* Cabecera */}
      <header className="relative mb-8">
        <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-end text-center sm:text-left">
          <Cover src={cover} size={240} priority rounded="rounded-3xl" className={`size-48 sm:size-56 shadow-lift ${liked ? 'hidden' : ''}`} />
          {liked && (
            <div className="grid place-items-center size-48 sm:size-56 rounded-3xl shadow-lift text-white" style={{ background: 'var(--brand-gradient)' }} aria-hidden>
              <svg viewBox="0 0 24 24" className="size-20" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 5 6.4 5c2 0 3.6 1.2 4.6 2.6C12 6.2 13.6 5 15.6 5 19 5 21.1 8.4 19.6 11.8 17.5 16.4 12 21 12 21z" /></svg>
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{liked ? t('yourCollection') : canEdit ? t('yourPlaylist') : t('playlist')}</p>
            <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold mt-1 outline-none line-clamp-2">{data.title}</h1>
            {data.description && <p className="text-sm text-muted mt-2 line-clamp-2">{data.description}</p>}
            <p className="text-sm text-muted mt-2">
              {t('songs', { count: data.trackCount })}{duration > 0 && ` · ${formatTime(duration)}`}
              {loadingAll && <span className="inline-flex items-center gap-1 ml-2"><Spinner className="size-3.5" /> {t('loadingRest')}</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-6">
          <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playSongs(tracks, 0)} disabled={!tracks.length}><Play className="size-5 fill-current" aria-hidden /> {t('play')}</button>
          <button type="button" className="btn btn-secondary h-12" onClick={() => {
            if (!player.queue.shuffle) player.toggleShuffle()
            player.playSongs(tracks, Math.floor(Math.random() * tracks.length))
          }} disabled={!tracks.length}><Shuffle className="size-4" aria-hidden /> {t('shuffle')}</button>
          {!liked && !canEdit && <SavePlaylistButton playlistId={playlistId} title={data.title} />}
          {runningJob || !tracks.length ? (
            <button type="button" className="btn btn-secondary" disabled title={t('downloadAllTitle')}>
              {runningJob ? <Spinner className="size-4" /> : <CloudDownload className="size-4" aria-hidden />} {runningJob ? t('downloading', { done: runningJob.done, total: runningJob.total }) : t('downloadToServer')}
            </button>
          ) : (
            <Menu
              label={t('downloadAllTitle')}
              triggerClassName="btn btn-secondary"
              trigger={<><CloudDownload className="size-4" aria-hidden /> {t('downloadToServer')}</>}
            >
              {(close) => (
                <>
                  <MenuItem icon={<Music />} onClick={() => { close(); void downloadAll('audio') }}>{tc('media.audio')}</MenuItem>
                  <MenuItem icon={<Video />} onClick={() => { close(); void downloadAll('video') }}>{tc('media.video')}</MenuItem>
                </>
              )}
            </Menu>
          )}
          {app.isAuthenticated && (
            <button type="button" className="btn btn-secondary" onClick={sync} disabled={!!runningJob}><RefreshCw className="size-4" aria-hidden /> {t('sync')}</button>
          )}
          {app.isAdmin && (
            <button type="button" className="btn btn-secondary" onClick={() => app.openScheduleDraft({ type: 'playlist', source_id: playlistId, name: data.title })}><CalendarClock className="size-4" aria-hidden /> {t('schedule')}</button>
          )}
          {isOfflineSupported() && (
            <button type="button" className="btn btn-ghost" onClick={saveAllOffline} disabled={!!savingOffline || !tracks.length}>
              {savingOffline ? <><Spinner className="size-4" /> {savingOffline.done}/{savingOffline.total}</> : <><WifiOff className="size-4" aria-hidden /> {t('saveOffline')}</>}
            </button>
          )}
          {canEdit && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(true)}><Pencil className="size-4" aria-hidden /> {t('edit')}</button>
              {canReorder && <button type="button" className="btn btn-ghost" aria-pressed={reorder} onClick={() => setReorder(!reorder)}><ArrowUpDown className="size-4" aria-hidden /> {reorder ? t('done') : t('reorder')}</button>}
              <button type="button" className="btn btn-danger" onClick={() => setDeleteOpen(true)}><Trash2 className="size-4" aria-hidden /> {t('delete')}</button>
            </>
          )}
        </div>
      </header>

      <p className="sr-only" aria-live="polite">{announce}</p>
      {reorder ? (
        <ReorderList tracks={tracks} onMove={moveTrack} />
      ) : (
        <div role="list" aria-label={t('songsOf', { title: data.title })} className="stagger">
          {tracks.slice(0, shownTracks).map((s, i) => (
            <div key={`${s.setVideoId ?? s.videoId}-${i}`} style={{ ['--i' as string]: i }}>
              <SongRow
                song={s}
                index={i}
                showIndex
                showAlbum
                onPlay={() => player.playSongs(tracks, i)}
                extraMenu={canEdit ? (close) => <RemoveFromListItem onClick={() => { close(); remove(s, i) }} /> : undefined}
              />
            </div>
          ))}
          {tracks.length === 0 && <p className="text-sm text-muted text-center py-10">{t('empty')}</p>}
        </div>
      )}
      {!reorder && !loadingAll && <RelatedSongs key={playlistId} tracks={tracks} onAdd={canEdit ? addRelated : undefined} />}

      {canEdit && <EditPlaylistDialog open={editOpen} onClose={() => setEditOpen(false)} playlist={data} onSaved={(c) => setData({ ...data, ...c })} />}
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('deleteConfirm', { title: data.title })}
        confirmLabel={t('deletePlaylist')}
        danger
        onConfirm={async () => {
          try {
            await deletePlaylist(playlistId)
            toast(t('deleted'), 'success')
            go('/library')
          } catch (e) {
            toast(getErrorMessage(e, t('deleteFailed')), 'error')
          }
        }}
      >
        {t('deleteBody')}
      </ConfirmDialog>
    </div>
  )
}

/** Modo reordenar: asa arrastrable + botones subir/bajar (accesible con teclado y lector). */
function ReorderList({ tracks, onMove }: { tracks: Song[]; onMove: (from: number, to: number) => void }) {
  const listRef = useRef<HTMLOListElement>(null)
  const { t } = useTranslation('playlist')
  const [drag, setDrag] = useState<{ from: number; over: number; pointerId: number } | null>(null)

  const findDrop = (y: number) => {
    const rows = Array.from(listRef.current?.children ?? []) as HTMLElement[]
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect()
      if (y < r.top + r.height / 2) return i
    }
    return rows.length
  }

  return (
    <ol
      ref={listRef}
      className="space-y-1"
      aria-label={t('reorderSongs')}
      onPointerMove={(e) => { if (drag && e.pointerId === drag.pointerId) setDrag({ ...drag, over: findDrop(e.clientY) }) }}
      onPointerUp={(e) => {
        if (!drag || e.pointerId !== drag.pointerId) return
        document.documentElement.classList.remove('dragging')
        onMove(drag.from, drag.over > drag.from ? drag.over - 1 : drag.over)
        setDrag(null)
      }}
      onPointerCancel={() => { document.documentElement.classList.remove('dragging'); setDrag(null) }}
    >
      {tracks.map((s, i) => (
        <li key={s.setVideoId ?? `${s.videoId}-${i}`} className={`relative flex items-center gap-3 rounded-xl p-2 bg-surface/60 border border-line/40 ${drag?.from === i ? 'scale-[1.01] shadow-lift opacity-80' : ''} has-[.handle:focus-visible]:ring-2 has-[.handle:focus-visible]:ring-accent`}>
          {drag && drag.over !== drag.from && drag.over !== drag.from + 1 && (drag.over === i || (drag.over === tracks.length && i === tracks.length - 1)) && <span className={`absolute ${drag.over === i ? '-top-1' : '-bottom-1'} left-3 right-3 h-0.5 rounded-full bg-accent`} aria-hidden />}
          <button
            type="button"
            className="handle icon-btn icon-btn-sm cursor-grab touch-none select-none"
            aria-label={t('dragHandle', { title: s.title })}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              document.documentElement.classList.add('dragging')
              setDrag({ from: i, over: i, pointerId: e.pointerId })
            }}
            onKeyDown={(e) => {
              if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); onMove(i, i - 1) }
              if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); onMove(i, i + 1) }
            }}
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
          <span className="w-6 text-center text-sm text-subtle tabular-nums">{i + 1}</span>
          <Cover src={s.thumbnail} size={40} rounded="rounded-lg" className="size-10" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{s.title}</span>
            <span className="block truncate text-xs text-muted">{s.artist}<SongDuration song={s} prefix=" · " /></span>
          </span>
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => onMove(i, i - 1)} disabled={i === 0} aria-label={t('moveUp', { title: s.title })}><ArrowUp className="size-4" aria-hidden /></button>
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => onMove(i, i + 1)} disabled={i === tracks.length - 1} aria-label={t('moveDown', { title: s.title })}><ArrowDown className="size-4" aria-hidden /></button>
        </li>
      ))}
    </ol>
  )
}

function EditPlaylistDialog({ open, onClose, playlist, onSaved }: { open: boolean; onClose: () => void; playlist: PlaylistDetail; onSaved: (c: { title: string; description: string }) => void }) {
  const [title, setTitle] = useState(playlist.title)
  const [description, setDescription] = useState(playlist.description || '')
  const [privacy, setPrivacy] = useState<Privacy | ''>('')
  const [busy, setBusy] = useState(false)
  const { t } = useTranslation('playlist')

  useEffect(() => {
    if (open) {
      setTitle(playlist.title)
      setDescription(playlist.description || '')
      setPrivacy('')
    }
  }, [open, playlist])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await editPlaylist(playlist.playlistId, { title: title.trim(), description, ...(privacy ? { privacy } : {}) })
      onSaved({ title: title.trim(), description })
      toast(t('updated'), 'success')
      onClose()
    } catch (err) {
      toast(getErrorMessage(err, t('saveFailed')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('editPlaylist')}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="ed-title" className="label">{t('titleLabel')}</label>
          <input id="ed-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} autoFocus />
        </div>
        <div>
          <label htmlFor="ed-desc" className="label">{t('description')}</label>
          <textarea id="ed-desc" className="input min-h-24" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} />
        </div>
        <div>
          <label htmlFor="ed-priv" className="label">{t('privacy')}</label>
          <select id="ed-priv" className="input" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy | '')}>
            <option value="">{t('privacyUnchanged')}</option>
            <option value="PRIVATE">{t('privacyPrivate')}</option>
            <option value="UNLISTED">{t('privacyUnlisted')}</option>
            <option value="PUBLIC">{t('privacyPublic')}</option>
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('save')}</button>
        </div>
      </form>
    </Dialog>
  )
}
