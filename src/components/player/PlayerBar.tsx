import { ChevronUp, ListMusic, Maximize2, Mic2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../player/PlayerContext'
import { useApp } from '../../context/AppContext'
import { getLocalCoverUrl } from '../../services/api'
import * as Q from '../../player/queue'
import { Cover } from '../../ui/primitives'
import { TLink } from '../../ui/navigation'
import { withViewTransition } from '../../ui/navigation'
import { CastButton, LikeButton, PlayPauseButton, ProgressBar, SleepTimerMenu, TransportControls, VolumeControl } from './controls'
import { ArtistLinks } from '../music'
import { useConnect } from '../../features/connect/ConnectProvider'
import { RemoteBar } from '../../features/connect/RemoteBar'
import { DevicePicker } from '../../features/connect/DevicePicker'
import { SpeedMenu } from '../../features/playback/SpeedMenu'
import { MiniPlayerButton } from '../../features/miniplayer/MiniPlayer'
import { useSwipe } from '../../ui/useSwipe'

export function currentCover(p: ReturnType<typeof usePlayer>): string | null {
  const cur = p.current
  if (!cur) return null
  if (cur.kind === 'remote') return cur.song.thumbnail
  return cur.track.hasCover ? getLocalCoverUrl(cur.playlist, cur.track.filename) : null
}

/** Reproductor flotante con efecto cristal. En móvil, versión compacta encima de la barra de pestañas. */
export function PlayerBar() {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const app = useApp()
  const connect = useConnect()
  const cur = p.current
  // Deslizar: arriba abre "Ahora suena"; izquierda/derecha = siguiente/anterior
  const swipe = useSwipe<HTMLDivElement>({
    onSwipeUp: () => withViewTransition(() => app.setNowPlayingOpen(true)),
    onSwipeLeft: () => p.next(),
    onSwipeRight: () => p.previous(),
    feedback: 'x',
    enabled: !!cur && !connect.remote,
  })
  // Connect: controlando otro dispositivo → la barra muestra y controla su estado
  if (connect.remote) return <RemoteBar />
  if (!cur) return null

  const open = () => withViewTransition(() => app.setNowPlayingOpen(true))
  const title = Q.itemTitle(cur)
  const cover = currentCover(p)
  const progress = p.playback.duration > 0 ? (p.playback.currentTime / p.playback.duration) * 100 : 0

  return (
    <div
      className="fixed z-40 inset-x-2 md:left-[calc(var(--sidebar-w)+0.75rem)] md:right-3 bottom-[calc(var(--tabbar-h)+0.5rem+env(safe-area-inset-bottom))] md:bottom-3"
      style={{ viewTransitionName: app.nowPlayingOpen ? 'none' : 'player-bar' }}
    >
      <div ref={swipe} className="glass-strong relative overflow-hidden rounded-2xl md:rounded-3xl border border-line/60 shadow-lift">
        {/* Progreso fino en móvil */}
        <div className="md:hidden absolute top-0 inset-x-0 h-0.5 bg-fg/10" aria-hidden>
          <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex items-center gap-3 px-2.5 py-2 md:px-4 md:py-2.5 md:h-[var(--player-h)]">
          {/* Info */}
          <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-none md:w-[28%]">
            <button type="button" onClick={open} className="relative shrink-0 rounded-xl overflow-hidden group" aria-label={t('bar.openNowPlaying')} style={{ viewTransitionName: app.nowPlayingOpen ? 'none' : 'now-cover' }}>
              <Cover src={cover} size={56} rounded="rounded-xl" className="size-12 md:size-14" />
              <span className="absolute inset-0 hidden md:grid place-items-center bg-black/40 text-white opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden>
                <ChevronUp className="size-5" />
              </span>
            </button>
            <button type="button" onClick={open} className="min-w-0 text-left md:hidden flex-1">
              <p className="truncate text-sm font-semibold">{title}</p>
              <p className="truncate text-xs text-muted">{p.playback.isLoading && !p.playback.duration ? t('preparing') : Q.itemSubtitle(cur)}</p>
            </button>
            <div className="min-w-0 hidden md:block">
              <button type="button" onClick={open} className="block max-w-full truncate text-sm font-semibold hover:underline text-left">{title}</button>
              <p className="truncate text-xs text-muted">
                {p.playback.isLoading && !p.playback.duration ? t('preparing') : cur.kind === 'remote' ? <ArtistLinks song={cur.song} /> : <TLink to={`/local/${encodeURIComponent(cur.playlist)}`} className="hover:underline">{Q.itemSubtitle(cur)}</TLink>}
              </p>
              {p.playback.error && <p className="text-xs text-danger truncate" role="alert">{p.playback.error}</p>}
            </div>
            <div className="hidden md:block"><LikeButton /></div>
          </div>

          {/* Transporte */}
          <div className="hidden md:flex flex-1 flex-col items-center gap-0.5 max-w-2xl mx-auto">
            <TransportControls />
            <div className="w-full"><ProgressBar compact /></div>
          </div>

          {/* Móvil: me gusta + play */}
          <div className="flex md:hidden items-center gap-1">
            <LikeButton />
            <PlayPauseButton />
          </div>

          {/* Extras */}
          <div className="hidden md:flex items-center justify-end gap-0.5 shrink-0 lg:min-w-[28%]">
            {cur.kind === 'remote' && (
              <button type="button" className="icon-btn icon-btn-sm max-2xl:hidden" onClick={() => withViewTransition(() => app.setNowPlayingOpen(true))} aria-label={t('tabs.lyrics')} title={t('tabs.lyrics')}>
                <Mic2 className="size-5" aria-hidden />
              </button>
            )}
            <button type="button" className="icon-btn icon-btn-sm max-2xl:hidden" onClick={open} aria-label={t('tabs.queue')} title={t('tabs.queue')}>
              <ListMusic className="size-5" aria-hidden />
            </button>
            <SpeedMenu />
            <SleepTimerMenu />
            <MiniPlayerButton />
            <CastButton />
            <DevicePicker />
            <VolumeControl className="hidden xl:flex shrink-0" />
            <button type="button" className="icon-btn icon-btn-sm" onClick={open} aria-label={t('bar.fullscreen')} title={t('nowPlaying.title')}>
              <Maximize2 className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
