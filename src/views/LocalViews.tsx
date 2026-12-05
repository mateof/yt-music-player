import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, CloudOff, Download, FileArchive, FolderDown, HardDrive, MoreHorizontal, Pause, Play, Trash2, WifiOff, XCircle, Ban, CalendarClock, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
import { artistByNameHref, splitArtistNames } from '../features/artist/artistLinks'
import { GoToAlbumItem } from '../features/album/songAlbum'
import { LocalFeedActions } from '../features/feeds/LocalFeedActions'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { isLongTrack, localTrackKey } from '../player/positions'
import { ListenProgress, PlayedMenuItems } from '../features/playback/ListenProgress'
import { MyLimits } from '../features/users/MyLimits'

// ================= Descargas del servidor =================

export function LocalView() {
  const res = useAsync(getLocalPlaylists, [], { cacheKey: 'local:playlists' })
  const { t } = useTranslation('local')
  useDocumentTitle(t('serverDownloads'))
  return (
    <div>
      <PageTitle eyebrow={t('onYourServer')} subtitle={t('serverDownloadsSubtitle')}>{t('serverDownloads')}</PageTitle>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonCards count={8} /> : (res.data?.length ?? 0) === 0 ? (
        <EmptyState icon={<FolderDown />} title={t('noDownloads')}>{t('noDownloadsHint')}</EmptyState>
      ) : (
        <CardGrid>
          {res.data!.map((pl, i) => (
            <div key={pl.name} style={{ ['--i' as string]: i }}>
              <MediaCard to={`/local/${encodeURIComponent(pl.name)}`} title={pl.name} subtitle={`${t('tracks', { count: pl.trackCount })} · ${pl.totalSizeFormatted}`} image={resolveBackendPath(pl.cover)} icon={<FolderDown className="size-1/3" />} priority={i < 3} />
            </div>
          ))}
        </CardGrid>
      )}
    </div>
  )
}

export function LocalPlaylistView() {
  const { playlistName = '' } = useParams<{ playlistName: string }>()
  const res = useAsync(() => getLocalPlaylistDetail(playlistName), [playlistName], { cacheKey: `local:${playlistName}` })
  const player = usePlayer()
  const go = useTransitionNavigate()
  const [offline, setOffline] = useState<Set<string>>(new Set())
  const [busyOffline, setBusyOffline] = useState<string | 'all' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<null | { kind: 'all' } | { kind: 'file'; track: LocalTrack }>(null)
  const { t } = useTranslation('local')
  const { t: tm } = useTranslation('music')
  useDocumentTitle(res.data?.name ?? playlistName)

  useEffect(() => {
    if (isOfflineSupported()) getOfflineTracks(playlistName).then(setOffline).catch(() => undefined)
  }, [playlistName])

  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (res.loading || !res.data) return <><SkeletonHero /><SkeletonRows count={10} /></>
  const d = res.data
  const tracks = d.tracks
  const coverTrack = tracks.find((tr) => tr.hasCover)
  const cover = coverTrack ? getLocalCoverUrl(playlistName, coverTrack.filename) : null
  const totalSec = tracks.reduce((a, tr) => a + (tr.durationSeconds || 0), 0)

  const toggleOffline = async (track: LocalTrack) => {
    setBusyOffline(track.filename)
    try {
      if (offline.has(track.filename)) {
        await removeLocalTrackOffline(playlistName, track.filename)
        setOffline((s) => { const n = new Set(s); n.delete(track.filename); return n })
      } else {
        await saveLocalTrackOffline(playlistName, track.filename)
        setOffline((s) => new Set(s).add(track.filename))
      }
      window.dispatchEvent(new Event('offline-changed'))
    } catch (e) {
      toast(getErrorMessage(e, t('saveOfflineFailed')), 'error')
    } finally {
      setBusyOffline(null)
    }
  }

  const saveAll = async () => {
    setBusyOffline('all')
    let ok = 0
    for (const track of tracks) {
      if (offline.has(track.filename)) continue
      try {
        await saveLocalTrackOffline(playlistName, track.filename)
        ok++
        setOffline((s) => new Set(s).add(track.filename))
      } catch {
        // seguir con el resto
      }
    }
    window.dispatchEvent(new Event('offline-changed'))
    setBusyOffline(null)
    toast(t('savedOfflineCount', { count: ok }), 'success')
  }

  return (
    <div>
      <header className="flex flex-col sm:flex-row gap-6 items-center sm:items-end text-center sm:text-left mb-8">
        <Cover src={cover} size={240} priority rounded="rounded-3xl" className="size-44 sm:size-52 shadow-lift" icon={<FolderDown className="size-1/3" />} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent inline-flex items-center gap-1.5"><HardDrive className="size-3.5" aria-hidden /> {t('onServer')}</p>
          <h1 id="main-heading" tabIndex={-1} className="text-3xl sm:text-5xl font-extrabold mt-1 outline-none">{d.name}</h1>
          <p className="text-sm text-muted mt-2">{t('tracks', { count: d.trackCount })} · {d.totalSizeFormatted}{totalSec > 0 && ` · ${formatTime(totalSec)}`}</p>
          <div className="flex flex-wrap gap-2 mt-5 justify-center sm:justify-start">
            <button type="button" className="btn btn-primary h-12 px-6" onClick={() => player.playLocalTracks(playlistName, tracks, 0)} disabled={!tracks.length}><Play className="size-5 fill-current" aria-hidden /> {t('play')}</button>
            <button type="button" className="btn btn-secondary h-12" onClick={() => triggerDownload(getLocalZipUrl(playlistName), `${playlistName}.zip`)}><FileArchive className="size-4" aria-hidden /> ZIP</button>
            <LocalFeedActions playlistName={playlistName} folder={d.folder} />
            {isOfflineSupported() && (
              <button type="button" className="btn btn-secondary h-12" onClick={saveAll} disabled={busyOffline !== null || offline.size === tracks.length}>
                {busyOffline === 'all' ? <Spinner className="size-4" /> : <WifiOff className="size-4" aria-hidden />} {offline.size === tracks.length && tracks.length ? t('allOffline') : t('saveOffline')}
              </button>
            )}
            <button type="button" className="btn btn-danger h-12" onClick={() => setConfirmDelete({ kind: 'all' })}><Trash2 className="size-4" aria-hidden /> {t('delete')}</button>
          </div>
        </div>
      </header>

      <div role="list" aria-label={t('tracksOf', { name: d.name })} className="stagger">
        {tracks.map((track, i) => {
          const isCurrent = player.isCurrentLocal(playlistName, track.filename)
          const playing = isCurrent && player.playback.isPlaying
          const title = track.tagTitle || track.title
          const longKey = isLongTrack(track) ? localTrackKey(playlistName, track) : null
          return (
            <div key={track.filename} role="listitem" style={{ ['--i' as string]: i }} className={`group cv-row flex items-center gap-3 rounded-xl px-2 py-1.5 ${isCurrent ? 'bg-accent/10' : 'hover:bg-surface2/80'}`}>
              <div className="w-6 text-center text-sm tabular-nums text-subtle">{isCurrent ? <EqBars playing={playing} /> : i + 1}</div>
              <button type="button" className="relative shrink-0 rounded-lg overflow-hidden" onClick={() => (isCurrent ? player.togglePlay() : player.playLocalTracks(playlistName, tracks, i))} aria-label={playing ? t('pauseTitle', { title }) : t('playTitle', { title })}>
                <Cover src={track.hasCover ? getLocalCoverUrl(playlistName, track.filename) : null} size={48} rounded="rounded-lg" className="size-12" />
                <span className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity ${playing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} aria-hidden>
                  {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-semibold ${isCurrent ? 'text-accent' : ''}`}>{title}</p>
                <p className="truncate text-xs text-muted">{[track.artist, track.album].filter(Boolean).join(' · ') || track.extension.replace('.', '').toUpperCase()}</p>
                {/* En móvil (en pantallas grandes van en sus columnas) */}
                <p className="sm:hidden truncate text-[11px] leading-4 text-subtle tabular-nums">{[track.durationSeconds ? formatTime(track.durationSeconds) : null, track.sizeFormatted].filter(Boolean).join(' · ')}</p>
                {longKey && <ListenProgress id={longKey} />}
              </div>
              {offline.has(track.filename) && <WifiOff className="size-4 text-accent shrink-0" aria-label={t('availableOffline')} />}
              <span className="hidden sm:block w-16 text-right text-xs text-subtle tabular-nums">{track.sizeFormatted}</span>
              <span className="hidden sm:block w-12 text-right text-xs text-subtle tabular-nums">{track.durationSeconds ? formatTime(track.durationSeconds) : ''}</span>
              <div className="reveal">
                <Menu label={t('moreOptions', { title })} triggerClassName="icon-btn icon-btn-sm" trigger={<MoreHorizontal className="size-5" aria-hidden />}>
                  {(close) => (
                    <>
                      <MenuItem icon={<Download />} onClick={() => { close(); triggerDownload(getLocalDownloadUrl(playlistName, track.filename), track.filename) }}>{t('downloadFile')}</MenuItem>
                      {isOfflineSupported() && (
                        <MenuItem icon={offline.has(track.filename) ? <CloudOff /> : <WifiOff />} disabled={busyOffline !== null} onClick={() => { close(); toggleOffline(track) }}>
                          {offline.has(track.filename) ? t('removeOffline') : t('saveOffline')}
                        </MenuItem>
                      )}
                      {longKey && <PlayedMenuItems id={longKey} duration={track.durationSeconds} close={close} />}
                      {splitArtistNames(track.artist).map((name, _k, all) => (
                        <MenuItem key={name} icon={<User />} onClick={() => { close(); go(artistByNameHref(name)) }}>{all.length > 1 ? tm('menu.goToArtistNamed', { name }) : tm('menu.goToArtist')}</MenuItem>
                      ))}
                      <GoToAlbumItem videoId={track.videoId} known={null} albumName={track.album} artist={splitArtistNames(track.artist)[0]} close={close} />
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 />} danger onClick={() => { close(); setConfirmDelete({ kind: 'file', track }) }}>{t('deleteFromServer')}</MenuItem>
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
        title={confirmDelete?.kind === 'all' ? t('deleteFolderConfirm', { name: d.name }) : t('deleteFileConfirm')}
        confirmLabel={t('delete')}
        onConfirm={async () => {
          try {
            if (confirmDelete?.kind === 'all') {
              await deleteLocalPlaylist(playlistName)
              toast(t('folderDeleted'), 'success')
              go('/local')
            } else if (confirmDelete?.kind === 'file') {
              await deleteLocalFile(playlistName, confirmDelete.track.filename)
              toast(t('fileDeleted'), 'success')
              res.reload()
            }
          } catch (e) {
            toast(getErrorMessage(e, t('deleteFailed')), 'error')
          }
        }}
      >
        {confirmDelete?.kind === 'all' ? t('deleteFolderBody', { count: d.trackCount, size: d.totalSizeFormatted }) : confirmDelete?.kind === 'file' ? t('deleteFileBody', { name: confirmDelete.track.filename }) : null}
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
  const { t } = useTranslation('local')
  useDocumentTitle(t('offline'))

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
        eyebrow={online ? t('savedOnDevice') : t('youAreOffline')}
        actions={songs.length > 0 ? <button type="button" className="btn btn-ghost" onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /> {t('clearAll')}</button> : undefined}
      >
        {t('offline')}
      </PageTitle>

      {!isOfflineSupported() && <ErrorBox>{t('offlineUnsupported')}</ErrorBox>}

      {estimate && (
        <div className="card p-4 mb-8 max-w-xl">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold inline-flex items-center gap-2"><HardDrive className="size-4 text-accent" aria-hidden /> {t('storage')}</span>
            <span className="text-muted">{t('usageOf', { used: formatBytes(estimate.usage), quota: formatBytes(estimate.quota) })}</span>
          </div>
          <progress className="w-full mt-3 h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-fg/10 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" value={usedPct} max={100} aria-label={t('spaceUsed')} />
          <p className="text-xs text-muted mt-2">{t('storageHint', { size: formatBytes(totalSongs) })}</p>
        </div>
      )}

      <Section title={t('savedSongs')}>
        {songs.length === 0 ? (
          <EmptyState icon={<WifiOff />} title={t('nothingSaved')}>{t('nothingSavedHint')}</EmptyState>
        ) : (
          <SongList
            songs={songs.map((s) => s.song)}
            contextLabel={t('savedOffline')}
            extraMenu={(song) => (close) => (
              <MenuItem icon={<CloudOff />} danger onClick={() => { close(); removeSongOffline(song.videoId).then(refresh) }}>{t('removeFromDevice')}</MenuItem>
            )}
          />
        )}
        {songs.length > 0 && <button type="button" className="btn btn-primary mt-4" onClick={() => player.playSongs(songs.map((s) => s.song), 0)}><Play className="size-4 fill-current" aria-hidden /> {t('playAll')}</button>}
      </Section>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} danger title={t('clearAllConfirm')} confirmLabel={t('clear')} onConfirm={async () => {
        await clearOfflineAudio()
        refresh()
        toast(t('offlineCleared'), 'success')
      }}>
        {t('clearAllBody')}
      </ConfirmDialog>
    </div>
  )
}

// ================= Actividad de descargas =================

export function DownloadsView() {
  const jobs = useJobs()
  const [loading, setLoading] = useState(true)
  const { t } = useTranslation('local')
  useDocumentTitle(t('activity'))
  useEffect(() => {
    jobs.refreshAll().catch(() => undefined).finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageTitle eyebrow={t('server')} subtitle={t('activitySubtitle')}>{t('activity')}</PageTitle>
      <MyLimits />
      {loading && jobs.jobs.length === 0 ? <SkeletonRows count={4} /> : jobs.jobs.length === 0 ? (
        <EmptyState icon={<FolderDown />} title={t('noJobs')}>{t('noJobsHint')}</EmptyState>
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
                      <span>{j.type === 'sync' ? t('jobSync') : t('jobDownload')}</span>
                      <span className="inline-flex items-center gap-1">{j.source?.type === 'schedule' ? <><CalendarClock className="size-3.5" aria-hidden /> {t('sourceSchedule')}</> : t('sourceManual')}</span>
                      {j.user && <span className="inline-flex items-center gap-1"><User className="size-3.5" aria-hidden /> {j.user}</span>}
                      <span>{timeAgo(j.created_at)}</span>
                    </p>
                  </div>
                  {active ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => jobs.cancelJob(j.id)}>{t('cancel')}</button>
                  ) : (
                    <div className="flex gap-1">
                      {j.status === 'completed' && <TLink to={`/local/${encodeURIComponent(folder)}`} className="btn btn-secondary btn-sm">{t('open')}</TLink>}
                      <button type="button" className="icon-btn icon-btn-sm" onClick={() => jobs.dismissJob(j.id)} aria-label={t('hide')}><XCircle className="size-4" aria-hidden /></button>
                    </div>
                  )}
                </div>
                <div className="mt-3">
                  <progress className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-fg/10 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" value={pct} max={100} aria-label={t('progress', { pct })} />
                  <p className="text-xs text-muted mt-1.5">
                    {t('jobSummary', { done: j.done, total: j.total, success: j.success, skipped: j.skipped, failed: j.failed })}
                    {j.current && active && <span className="block truncate">{t('now', { current: j.current })}</span>}
                  </p>
                  {j.errors.length > 0 && (
                    <details className="mt-2 text-xs">
                      <summary className="cursor-pointer text-danger">{t('errors', { count: j.errors.length })}</summary>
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
