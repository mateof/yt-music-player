import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MonitorSpeaker, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { formatTime } from '../../services/api'
import { ConnectState } from '../../services/connect'
import { Cover, Slider } from '../../ui/primitives'
import { estimatePosition, useConnect } from './ConnectProvider'
import { DevicePicker } from './DevicePicker'
import { useSwipe } from '../../ui/useSwipe'

/** Reloj que avanza solo mientras haga falta y la pestaña esté visible. */
function useTicker(active: boolean, ms = 500): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    let id: number | null = null
    const start = () => {
      if (id === null && document.visibilityState === 'visible') id = window.setInterval(() => setNow(Date.now()), ms)
    }
    const stop = () => {
      if (id !== null) window.clearInterval(id)
      id = null
    }
    const onVis = () => (document.visibilityState === 'visible' ? (setNow(Date.now()), start()) : stop())
    start()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [active, ms])
  return now
}

const EMPTY: ConnectState = { track: null, position: 0, duration: 0, paused: true, volume: 1, queue: [], index: -1, updated_at: 0 }

/**
 * Barra del reproductor en modo control remoto: muestra el estado del dispositivo controlado
 * y le envía los comandos en lugar de usar el reproductor local.
 */
export function RemoteBar() {
  const { t } = useTranslation('connect')
  const c = useConnect()
  const device = c.remote
  const st = device?.state ?? EMPTY
  const receivedAt = device ? c.receivedAt(device.id) : 0
  // Cambios optimistas hasta que llegue el estado nuevo
  const [optimistic, setOptimistic] = useState<{ paused?: boolean; volume?: number; position?: number; for: number } | null>(null)
  useEffect(() => setOptimistic(null), [st.updated_at])
  const paused = optimistic?.paused ?? st.paused
  const now = useTicker(!!device && !paused)
  const [drag, setDrag] = useState<number | null>(null)
  const [volDrag, setVolDrag] = useState<number | null>(null)
  // Deslizar izquierda/derecha = siguiente/anterior en el dispositivo controlado
  const swipe = useSwipe<HTMLDivElement>({
    onSwipeLeft: () => device && st.track && c.sendCommand(device.id, 'next'),
    onSwipeRight: () => device && st.track && c.sendCommand(device.id, 'prev'),
    feedback: 'x',
    enabled: !!device,
  })
  if (!device) return null

  const send = (command: Parameters<typeof c.sendCommand>[1], args?: Parameters<typeof c.sendCommand>[2]) => c.sendCommand(device.id, command, args)
  const duration = st.duration || st.track?.duration || 0
  const position = drag ?? optimistic?.position ?? estimatePosition({ ...st, paused }, receivedAt, now)
  const volume = volDrag ?? optimistic?.volume ?? st.volume
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0
  const hasTrack = !!st.track

  const toggle = () => {
    if (send(paused ? 'play' : 'pause')) setOptimistic({ ...optimistic, paused: !paused, for: st.updated_at })
  }
  const commitSeek = () => {
    if (drag !== null && send('seek', { position: drag })) setOptimistic({ ...optimistic, position: drag, for: st.updated_at })
    setDrag(null)
  }
  const commitVolume = () => {
    if (volDrag !== null && send('volume', { volume: volDrag })) setOptimistic({ ...optimistic, volume: volDrag, for: st.updated_at })
    setVolDrag(null)
  }

  return (
    <div
      className="fixed z-40 inset-x-2 md:left-[calc(var(--sidebar-w)+0.75rem)] md:right-3 bottom-[calc(var(--tabbar-h)+0.5rem+env(safe-area-inset-bottom))] md:bottom-3"
      role="region"
      aria-label={t('remote.region', { name: device.name })}
    >
      <div ref={swipe} className="glass-strong relative overflow-hidden rounded-2xl md:rounded-3xl border border-accent/50 shadow-lift">
        <div className="flex items-center gap-2 px-3 py-1 text-xs font-semibold bg-accent/15 text-accent">
          <MonitorSpeaker className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate flex-1">{t('remote.controlling', { name: device.name })}</span>
          <button type="button" className="underline underline-offset-2 hover:no-underline shrink-0" onClick={() => c.selectTarget(null)}>
            {t('remote.backHere')}
          </button>
        </div>
        <div className="md:hidden absolute top-[1.625rem] inset-x-0 h-0.5 bg-fg/10" aria-hidden>
          <div className="h-full bg-accent" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex items-center gap-3 px-2.5 py-2 md:px-4 md:py-2.5">
          <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-none md:w-[28%]">
            <Cover src={st.track?.thumbnail ?? null} size={56} rounded="rounded-xl" className="size-12 md:size-14 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{st.track?.title ?? t('remote.nothing')}</p>
              <p className="truncate text-xs text-muted">{st.track?.artist ?? device.name}</p>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center gap-0.5 max-w-2xl mx-auto max-md:flex-none">
            <div className="flex items-center justify-center gap-1 sm:gap-2">
              <button type="button" className="icon-btn [&_svg]:size-5 max-md:hidden" onClick={() => send('prev')} disabled={!hasTrack} aria-label={t('remote.prev')} title={t('remote.prev')}>
                <SkipBack className="fill-current" aria-hidden />
              </button>
              <button
                type="button"
                onClick={toggle}
                disabled={!hasTrack}
                className="grid place-items-center rounded-full bg-fg text-bg shadow-soft size-11 [&_svg]:size-5 transition-[scale,opacity] hover:scale-105 active:scale-95 disabled:opacity-40"
                aria-label={paused ? t('remote.play') : t('remote.pause')}
              >
                {paused ? <Play className="fill-current ml-0.5" aria-hidden /> : <Pause className="fill-current" aria-hidden />}
              </button>
              <button type="button" className="icon-btn [&_svg]:size-5" onClick={() => send('next')} disabled={!hasTrack} aria-label={t('remote.next')} title={t('remote.next')}>
                <SkipForward className="fill-current" aria-hidden />
              </button>
            </div>
            <div className="w-full hidden md:flex items-center gap-3 text-[11px] tabular-nums text-muted">
              <span className="w-10 text-right">{formatTime(position)}</span>
              <Slider
                min={0}
                max={duration || 1}
                step={1}
                value={Math.min(position, duration || position)}
                onChange={setDrag}
                onPointerUp={commitSeek}
                onKeyUp={commitSeek}
                onBlur={commitSeek}
                label={t('remote.position')}
                valueText={t('remote.positionValue', { position: formatTime(position), duration: formatTime(duration) })}
                disabled={!hasTrack || !duration}
                className="flex-1"
              />
              <span className="w-10">{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-0.5 md:w-[28%]">
            <div className="hidden lg:flex items-center gap-1">
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => { const v = volume > 0 ? 0 : 1; if (send('volume', { volume: v })) setOptimistic({ ...optimistic, volume: v, for: st.updated_at }) }}
                aria-label={volume > 0 ? t('remote.mute') : t('remote.unmute')}
              >
                {volume > 0 ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
              </button>
              <Slider
                min={0}
                max={100}
                value={Math.round(volume * 100)}
                onChange={(n) => setVolDrag(n / 100)}
                onPointerUp={commitVolume}
                onKeyUp={commitVolume}
                onBlur={commitVolume}
                label={t('remote.volume')}
                valueText={`${Math.round(volume * 100)} %`}
                className="w-24"
              />
            </div>
            <DevicePicker />
          </div>
        </div>
      </div>
    </div>
  )
}
