import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, CloudOff, Download, FileArchive, FolderDown, HardDrive, MoreHorizontal, Pause, Play, Trash2, WifiOff, XCircle, Ban, CalendarClock, User } from 'lucide-react'
import {
  LocalTrack, deleteLocalFile, deleteLocalPlaylist, getErrorMessage, getLocalCoverUrl, getLocalDownloadUrl, getLocalPlaylistDetail,
  getLocalPlaylists, getLocalZipUrl, getOfflineSongs, getOfflineTracks, getStorageEstimate, isJobActive, isOfflineSupported,
  removeLocalTrackOffline, removeSongOffline, resolveBackendPath, saveLocalTrackOffline, triggerDownload, clearOfflineAudio,
  formatBytes, formatTime, timeAgo,
} from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { useJobs } from '../context/JobsContext'
import { useAsync } from '../ui/useAsync'
import { Cover, EmptyState, ErrorBox, Menu, MenuItem, MenuSeparator, PageTitle, Section, SkeletonCards, SkeletonHero, SkeletonRows, Spinner } from '../ui/primitives'
import { TLink, useTransitionNavigate } from '../ui/navigation'
import { toast } from '../ui/toast'
import { CardGrid, EqBars, MediaCard, SongList } from '../components/music'
import { LocalFeedActions } from '../features/feeds/LocalFeedActions'
import { ConfirmDialog } from '../components/dialogs/dialogs'

// ================= Descargas del servidor =================

export function LocalView() {
  const res = useAsync(getLocalPlaylists, [])
  return (
    <div>
      <PageTitle eyebrow="En tu servidor" subtitle="Música descargada al servidor. También disponible en apps Subsonic.">Descargas del servidor</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonCards count={8} /> : (res.data?.length ?? 0) === 0 ? (
        <EmptyState icon={<FolderDown />} title="Aún no hay descargas">Abre una playlist y pulsa "Descargar al servidor" o crea una programación.</EmptyState>
      ) : (
        <CardGrid>
          {res.data!.map((pl, i) => (
            <div key={pl.name} style={{ ['--i' as string]: i }}>
              <MediaCard to={`/local/${encodeURIComponent(pl.name)}`} title={pl.name} subtitle={`${pl.trackCount} pistas · ${pl.totalSizeFormatted}`} image={resolveBackendPath(pl.cover)} icon={<FolderDown className="size-1/3" />} priority={i < 3} />
            </div>
          ))}
        </CardGrid>
      )}
    </div>
  )
}

export function LocalPlaylistView() {
  const { playlistName = '' } = useParams<{ playlistName: string }>()
  const res = useAsync(() => getLocalPlaylistDetail(playlistName), [playlistName])
  const player = usePlayer()
  const go = useTransitionNavigate()
  const [offline, setOffline] = useState<Set<string>>(new Set())
  const [busyOffline, setBusyOffline] = useState<string | 'all' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<null | { kind: 'all' } | { kind: 'file'; track: LocalTrack }>(null)

  useEffect(() => {
    if (isOfflineSupported()) getOfflineTracks(playlistName).then(setOffline).catch(() => undefined)
  }, [playlistName])

  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (res.loading || !res.data) return <><SkeletonHero /><SkeletonRows count={10} /></>
  const d = res.data
  const tracks = d.tracks
  const coverTrack = tracks.find((t) => t.hasCover)
  const cover = coverTrack ? getLocalCoverUrl(playlistName, coverTrack.filename) : null
  const totalSec = tracks.reduce((a, t) => a + (t.durationSeconds || 0), 0)

  const toggleOffline = async (t: LocalTrack) => {
    setBusyOffline(t.filename)
    try {
      if (offline.has(t.filename)) {
        await removeLocalTrackOffline(playlistName, t.filename)
        setOffline((s) => { const n = new Set(s); n.delete(t.filename); return n })
      } else {
        await saveLocalTrackOffline(playlistName, t.filename)
        setOffline((s) => new Set(s).add(t.filename))
      }
      window.dispatchEvent(new Event('offline-changed'))
    } catch (e) {
      toast(getErrorMessage(e, 'No se pudo guardar sin conexión'), 'error')
    } finally {
      setBusyOffline(null)
    }
  }

  const saveAll = async () => {
    setBusyOffline('all')
    let ok = 0
    for (const t of tracks) {
      if (offline.has(t.filename)) continue
      try {
        await saveLocalTrackOffline(playlistName, t.filename)
        ok++
        setOffline((s) => new Set(s).add(t.filename))
      } catch {
        // seguir con el resto
      }
    }
    window.dispatchEvent(new Event('offline-changed'))
    setBusyOffline(null)
    toast(`${ok} pistas guardadas sin conexión`, 'success')
  }

  return (
    <div>
      <header className="flex flex-col sm:flex-row gap-6 items-center sm:items-end text-center sm:text-left mb-8">
        <Cover src={cover} size={240} priority rounded="rounded-3xl" className="size-44 sm:size-52 shadow-lift" icon={<FolderDown className="size-1/3" />} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent inline-flex items-center gap-1.5"><HardDrive className="size-3.5" aria-hidden /> En el servidor</p>
          <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold mt-1 outline-none">{d.name}</h1>
          <p className="text-sm text-muted mt-2">{d.trackCount} pistas · {d.totalSizeFormatted}{totalSec > 0 && ` · ${formatTime(totalSec)}`}</p>
          <div className="flex flex-wrap gap-2 mt-5 justify-center sm:justify-start">
            <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playLocalTracks(playlistName, tracks, 0)} disabled={!tracks.length}><Play className="size-5 fill-current" aria-hidden /> Reproducir</button>
            <button type="button" className="btn btn-secondary h-12" onClick={() => triggerDownload(getLocalZipUrl(playlistName), `${playlistName}.zip`)}><FileArchive className="size-4" aria-hidden /> ZIP</button>
            <LocalFeedActions playlistName={playlistName} folder={d.folder} />
            {isOfflineSupported() && (
              <button type="button" className="btn btn-secondary h-12" onClick={saveAll} disabled={busyOffline !== null || offline.size === tracks.length}>
                {busyOffline === 'all' ? <Spinner className="size-4" /> : <WifiOff className="size-4" aria-hidden />} {offline.size === tracks.length && tracks.length ? 'Todo sin conexión' : 'Guardar sin conexión'}
              </button>
            )}
            <button type="button" className="btn btn-danger h-12" onClick={() => setConfirmDelete({ kind: 'all' })}><Trash2 className="size-4" aria-hidden /> Eliminar</button>
          </div>
        </div>
      </header>

      <div role="list" aria-label={`Pistas de ${d.name}`} className="stagger">
        {tracks.map((t, i) => {
          const isCurrent = player.isCurrentLocal(playlistName, t.filename)
          const playing = isCurrent && player.playback.isPlaying
          const title = t.tagTitle || t.title
          return (
            <div key={t.filename} role="listitem" style={{ ['--i' as string]: i }} className={`group cv-row flex items-center gap-3 rounded-xl px-2 py-1.5 ${isCurrent ? 'bg-accent/10' : 'hover:bg-surface2/80'}`}>
              <div className="w-6 text-center text-sm tabular-nums text-subtle">{isCurrent ? <EqBars playing={playing} /> : i + 1}</div>
              <button type="button" className="relative shrink-0 rounded-lg overflow-hidden" onClick={() => (isCurrent ? player.togglePlay() : player.playLocalTracks(playlistName, tracks, i))} aria-label={playing ? `Pausar ${title}` : `Reproducir ${title}`}>
                <Cover src={t.hasCover ? getLocalCoverUrl(playlistName, t.filename) : null} size={48} rounded="rounded-lg" className="size-12" />
                <span className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity ${playing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} aria-hidden>
                  {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-semibold ${isCurrent ? 'text-accent' : ''}`}>{title}</p>
                <p className="truncate text-xs text-muted">{[t.artist, t.album].filter(Boolean).join(' · ') || t.extension.replace('.', '').toUpperCase()}</p>
              </div>
              {offline.has(t.filename) && <WifiOff className="size-4 text-accent shrink-0" aria-label="Disponible sin conexión" />}
              <span className="hidden sm:block w-16 text-right text-xs text-subtle tabular-nums">{t.sizeFormatted}</span>
              <span className="hidden sm:block w-12 text-right text-xs text-subtle tabular-nums">{t.durationSeconds ? formatTime(t.durationSeconds) : ''}</span>
              <div className="reveal">
                <Menu label={`Más opciones para ${title}`} triggerClassName="icon-btn icon-btn-sm" trigger={<MoreHorizontal className="size-5" aria-hidden />}>
                  {(close) => (
                    <>
                      <MenuItem icon={<Download />} onClick={() => { close(); triggerDownload(getLocalDownloadUrl(playlistName, t.filename), t.filename) }}>Descargar archivo</MenuItem>
                      {isOfflineSupported() && (
                        <MenuItem icon={offline.has(t.filename) ? <CloudOff /> : <WifiOff />} disabled={busyOffline !== null} onClick={() => { close(); toggleOffline(t) }}>
                          {offline.has(t.filename) ? 'Quitar de sin conexión' : 'Guardar sin conexión'}
                        </MenuItem>
                      )}
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 />} danger onClick={() => { close(); setConfirmDelete({ kind: 'file', track: t }) }}>Eliminar del servidor</MenuItem>
                    </>
                  )}
                </Menu>
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        danger
        title={confirmDelete?.kind === 'all' ? `¿Eliminar "${d.name}" del servidor?` : '¿Eliminar este archivo?'}
        confirmLabel="Eliminar"
        onConfirm={async () => {
          try {
            if (confirmDelete?.kind === 'all') {
              await deleteLocalPlaylist(playlistName)
              toast('Carpeta eliminada del servidor', 'success')
              go('/local')
            } else if (confirmDelete?.kind === 'file') {
              await deleteLocalFile(playlistName, confirmDelete.track.filename)
              toast('Archivo eliminado', 'success')
              res.reload()
            }
          } catch (e) {
            toast(getErrorMessage(e, 'No se pudo eliminar'), 'error')
          }
        }}
      >
        {confirmDelete?.kind === 'all' ? `Se borrarán ${d.trackCount} archivos (${d.totalSizeFormatted}). No se puede deshacer.` : confirmDelete?.kind === 'file' ? `${confirmDelete.track.filename} se borrará del servidor. No se puede deshacer.` : null}
      </ConfirmDialog>
    </div>
  )
}

// ================= Sin conexión =================

export function OfflineView() {
  const player = usePlayer()
  const [songs, setSongs] = useState(getOfflineSongs)
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)

  const refresh = () => {
    setSongs(getOfflineSongs())
    getStorageEstimate().then(setEstimate).catch(() => undefined)
  }
  useEffect(() => {
    refresh()
    window.addEventListener('offline-changed', refresh)
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      window.removeEventListener('offline-changed', refresh)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])

  const usedPct = estimate && estimate.quota ? Math.min(100, (estimate.usage / estimate.quota) * 100) : 0
  const totalSongs = songs.reduce((a, s) => a + s.size, 0)

  return (
    <div>
      <PageTitle
        eyebrow={online ? 'Guardado en este dispositivo' : 'Estás sin conexión'}
        actions={songs.length > 0 ? <button type="button" className="btn btn-ghost" onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /> Borrar todo</button> : undefined}
      >
        Sin conexión
      </PageTitle>

      {!isOfflineSupported() && <ErrorBox>Este navegador no permite guardar audio sin conexión.</ErrorBox>}

      {estimate && (
        <div className="card p-4 mb-8 max-w-xl">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold inline-flex items-center gap-2"><HardDrive className="size-4 text-accent" aria-hidden /> Almacenamiento</span>
            <span className="text-muted">{formatBytes(estimate.usage)} de {formatBytes(estimate.quota)}</span>
          </div>
          <progress className="w-full mt-3 h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-fg/10 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" value={usedPct} max={100} aria-label="Espacio usado" />
          <p className="text-xs text-muted mt-2">Canciones de YouTube guardadas: {formatBytes(totalSongs)}. Las pistas del servidor guardadas se marcan en su carpeta.</p>
        </div>
      )}

      <Section title="Canciones guardadas">
        {songs.length === 0 ? (
          <EmptyState icon={<WifiOff />} title="Nada guardado todavía">Usa "Guardar sin conexión" en el menú de cualquier canción o en una playlist.</EmptyState>
        ) : (
          <SongList
            songs={songs.map((s) => s.song)}
            contextLabel="Guardado sin conexión"
            extraMenu={(song) => (close) => (
              <MenuItem icon={<CloudOff />} danger onClick={() => { close(); removeSongOffline(song.videoId).then(refresh) }}>Quitar de este dispositivo</MenuItem>
            )}
          />
        )}
        {songs.length > 0 && <button type="button" className="btn btn-primary mt-4" onClick={() => player.playSongs(songs.map((s) => s.song), 0)}><Play className="size-4 fill-current" aria-hidden /> Reproducir todo</button>}
      </Section>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger title="¿Borrar todo lo guardado sin conexión?" confirmLabel="Borrar" onConfirm={async () => {
        await clearOfflineAudio()
        refresh()
        toast('Audio sin conexión borrado', 'success')
      }}>
        Se liberará el espacio de este dispositivo. Las canciones siguen disponibles en línea.
      </ConfirmDialog>
    </div>
  )
}

// ================= Actividad de descargas =================

export function DownloadsView() {
  const jobs = useJobs()
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    jobs.refreshAll().catch(() => undefined).finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageTitle eyebrow="Servidor" subtitle="Descargas al servidor en segundo plano. Siguen aunque cierres la app.">Actividad de descargas</PageTitle>
      {loading && jobs.jobs.length === 0 ? <SkeletonRows count={4} /> : jobs.jobs.length === 0 ? (
        <EmptyState icon={<FolderDown />} title="Sin descargas">Las descargas de playlists y programaciones aparecerán aquí.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {jobs.jobs.map((j) => {
            const active = isJobActive(j)
            const pct = j.total ? Math.round((j.done / j.total) * 100) : 0
            const folder = j.folder.split(/[\\/]/).pop() || j.playlist_name
            const Icon = j.status === 'completed' ? CheckCircle2 : j.status === 'failed' ? XCircle : j.status === 'cancelled' ? Ban : FolderDown
            const tone = j.status === 'completed' ? 'text-success' : j.status === 'failed' ? 'text-danger' : 'text-accent'
            return (
              <li key={j.id} className="card p-4">
                <div className="flex items-start gap-3">
                  {active ? <Spinner className="size-5 mt-0.5" /> : <Icon className={`size-5 mt-0.5 ${tone}`} aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate">{j.playlist_name}</p>
                    <p className="text-xs text-muted flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
                      <span>{j.type === 'sync' ? 'Sincronización' : 'Descarga'}</span>
                      <span className="inline-flex items-center gap-1">{j.source?.type === 'schedule' ? <><CalendarClock className="size-3.5" aria-hidden /> Programación</> : 'Manual'}</span>
                      {j.user && <span className="inline-flex items-center gap-1"><User className="size-3.5" aria-hidden /> {j.user}</span>}
                      <span>{timeAgo(j.created_at)}</span>
                    </p>
                  </div>
                  {active ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => jobs.cancelJob(j.id)}>Cancelar</button>
                  ) : (
                    <div className="flex gap-1">
                      {j.status === 'completed' && <TLink to={`/local/${encodeURIComponent(folder)}`} className="btn btn-secondary btn-sm">Abrir</TLink>}
                      <button type="button" className="icon-btn icon-btn-sm" onClick={() => jobs.dismissJob(j.id)} aria-label="Ocultar"><XCircle className="size-4" aria-hidden /></button>
                    </div>
                  )}
                </div>
                <div className="mt-3">
                  <progress className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-fg/10 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" value={pct} max={100} aria-label={`Progreso ${pct} %`} />
                  <p className="text-xs text-muted mt-1.5">
                    {j.done}/{j.total} · {j.success} nuevas · {j.skipped} ya estaban · {j.failed} fallidas
                    {j.current && active && <span className="block truncate">Ahora: {j.current}</span>}
                  </p>
                  {j.errors.length > 0 && (
                    <details className="mt-2 text-xs">
                      <summary className="cursor-pointer text-danger">{j.errors.length} errores</summary>
                      <ul className="mt-1 space-y-0.5 text-muted">{j.errors.slice(0, 20).map((e, i) => <li key={i}>{e.track}: {e.error}</li>)}</ul>
                    </details>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
