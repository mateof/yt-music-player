import { useEffect, useRef, useState } from 'react'
import {
  Cast, Heart, Moon, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import { getErrorMessage, rateSong, formatTime } from '../../services/api'
import { useApp } from '../../context/AppContext'
import { Menu, MenuItem, MenuSeparator, Slider, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { useRating } from '../../features/likes/likedSongs'

export function PlayPauseButton({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const { isPlaying, isLoading } = p.playback
  const cls = size === 'lg' ? 'size-16 [&_svg]:size-7' : 'size-11 [&_svg]:size-5'
  return (
    <button
      type="button"
      onClick={p.togglePlay}
      disabled={!p.current}
      className={`relative grid place-items-center rounded-full bg-fg text-bg shadow-soft transition-[scale,opacity] hover:scale-105 active:scale-95 disabled:opacity-40 ${cls}`}
      aria-label={isPlaying ? t('controls.pause') : t('controls.play')}
    >
      {isLoading && isPlaying ? <Spinner className="size-6 !text-bg" label={t('preparing')} /> : isPlaying ? <Pause className="fill-current" aria-hidden /> : <Play className="fill-current ml-0.5" aria-hidden />}
    </button>
  )
}

export function TransportControls({ size = 'md', showShuffleRepeat = true }: { size?: 'md' | 'lg'; showShuffleRepeat?: boolean }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const { queue } = p
  const big = size === 'lg'
  const btn = big ? 'icon-btn size-12 [&_svg]:size-6' : 'icon-btn [&_svg]:size-5'
  return (
    <div className={`flex items-center justify-center ${big ? 'gap-4 sm:gap-6' : 'gap-1 sm:gap-2'}`}>
      {showShuffleRepeat && (
        <button type="button" className={btn} onClick={p.toggleShuffle} aria-pressed={queue.shuffle} aria-label={t('controls.shuffle')} title={t('controls.shuffle')}>
          <Shuffle aria-hidden />
        </button>
      )}
      <button type="button" className={btn} onClick={p.previous} disabled={!p.hasPrevious} aria-label={t('controls.previous')} title={t('controls.previousHint')}>
        <SkipBack className="fill-current" aria-hidden />
      </button>
      <PlayPauseButton size={size} />
      <button type="button" className={btn} onClick={p.next} disabled={!p.hasNext} aria-label={t('controls.next')} title={t('controls.nextHint')}>
        <SkipForward className="fill-current" aria-hidden />
      </button>
      {showShuffleRepeat && (
        <button
          type="button"
          className={btn}
          onClick={p.cycleRepeat}
          aria-pressed={queue.repeat !== 'off'}
          aria-label={queue.repeat === 'one' ? t('controls.repeatOne') : queue.repeat === 'all' ? t('controls.repeatAll') : t('controls.repeatOff')}
          title={t('controls.repeat')}
        >
          {queue.repeat === 'one' ? <Repeat1 aria-hidden /> : <Repeat aria-hidden />}
        </button>
      )}
    </div>
  )
}

/** Barra de progreso: arrastrar no salta hasta soltar (evita peticiones Range en cada píxel). */
export function ProgressBar({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const { currentTime, buffered } = usePlayerTime()
  // Antes de cargar el audio, usar la duración conocida de la canción para mostrar el total
  const known = p.current?.kind === 'remote' ? p.current.song.durationSeconds : p.current?.track.durationSeconds
  const duration = p.playback.duration > 0 ? p.playback.duration : known || 0
  const [dragValue, setDragValueState] = useState<number | null>(null)
  // Copia síncrona: varios eventos de «soltar» pueden llegar seguidos y solo debe saltar una vez
  const dragRef = useRef<number | null>(null)
  const setDragValue = (v: number | null) => { dragRef.current = v; setDragValueState(v) }
  const max = isFinite(duration) && duration > 0 ? duration : 0
  const value = dragValue ?? Math.min(currentTime, max || currentTime)
  const seekRef = useRef(p.seek)
  seekRef.current = p.seek

  const commitSeek = () => {
    const v = dragRef.current
    setDragValue(null)
    if (v !== null) seekRef.current(v)
  }
  const commitRef = useRef(commitSeek)
  commitRef.current = commitSeek
  // Al arrastrar con el dedo el navegador suele mandar pointercancel en vez de pointerup: el «change»
  // nativo del deslizador llega siempre al soltar (ratón, dedo o teclado)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const onCommit = () => commitRef.current()
    el.addEventListener('change', onCommit)
    return () => el.removeEventListener('change', onCommit)
  }, [])

  return (
    <div className={`flex items-center gap-3 ${compact ? 'text-[11px]' : 'text-xs'} tabular-nums text-muted`}>
      <span className="w-10 text-right">{formatTime(value)}</span>
      <Slider
        min={0}
        max={max || 1}
        step={0.1}
        value={value}
        buffered={max ? buffered : undefined}
        ref={inputRef}
        onChange={setDragValue}
        onPointerUp={commitSeek}
        onTouchEnd={commitSeek}
        onKeyUp={commitSeek}
        onBlur={commitSeek}
        label={t('controls.position')}
        valueText={t('controls.positionValue', { current: formatTime(value), total: formatTime(max) })}
        disabled={!p.current || !max}
        className="flex-1"
      />
      <span className="w-10">{formatTime(max)}</span>
    </div>
  )
}

export function VolumeControl({ className = '' }: { className?: string }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const { volume, muted } = p.playback
  const v = muted ? 0 : volume
  const Icon = v === 0 ? VolumeX : v < 0.5 ? Volume1 : Volume2
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button type="button" className="icon-btn icon-btn-sm" onClick={p.toggleMute} aria-label={muted ? t('controls.unmute') : t('controls.mute')} aria-pressed={muted} title={t('controls.muteHint')}>
        <Icon className="size-5" aria-hidden />
      </button>
      <Slider min={0} max={100} value={Math.round(v * 100)} onChange={(n) => p.setVolume(n / 100)} label={t('controls.volume')} valueText={t('controls.volumeValue', { percent: Math.round(v * 100) })} className="w-24" />
    </div>
  )
}

export function LikeButton({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const app = useApp()
  const song = p.currentSong
  const rating = useRating(song)
  if (!song) return null
  const liked = rating === 'LIKE'
  const toggle = async () => {
    if (!app.isAuthenticated) return app.requestLogin()
    const next = liked ? 'INDIFFERENT' : 'LIKE'
    p.setRating(song.videoId, next)
    try {
      await rateSong(song.videoId, next)
    } catch (e) {
      p.setRating(song.videoId, rating)
      toast(getErrorMessage(e, t('errors.rate')), 'error')
    }
  }
  return (
    <button type="button" className={className} onClick={toggle} aria-pressed={liked} aria-label={liked ? t('controls.unlike') : t('controls.like')} title={t('controls.like')}>
      <Heart className={`size-5 ${liked ? 'fill-current text-accent' : ''}`} aria-hidden />
    </button>
  )
}

export function CastButton({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  if (!p.castSupported || p.castState === 'unavailable') return null
  const connected = p.castState === 'connected'
  return (
    <button type="button" className={className} onClick={() => p.promptCast()} aria-pressed={connected} aria-label={connected ? t('cast.connected') : t('cast.prompt')} title={t('cast.title')}>
      <Cast className={`size-5 ${connected ? 'text-accent' : ''} ${p.castState === 'connecting' ? 'animate-pulse' : ''}`} aria-hidden />
    </button>
  )
}

function useCountdown(endsAt: number | null): string {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!endsAt) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [endsAt])
  if (!endsAt) return ''
  return formatTime(Math.max(0, (endsAt - now) / 1000))
}

export function SleepTimerMenu() {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const timer = p.sleepTimer
  const remaining = useCountdown(timer.mode === 'time' ? timer.endsAt : null)
  const active = timer.mode !== 'off'
  return (
    <Menu
      label={t('sleep.label')}
      triggerClassName={`icon-btn icon-btn-sm ${active ? 'text-accent' : ''}`}
      trigger={<span className="relative"><Moon className="size-5" aria-hidden />{active && <span className="sr-only">{t('sleep.active')}</span>}</span>}
    >
      {(close) => (
        <>
          <p className="px-3 py-1.5 text-xs text-muted">
            {timer.mode === 'time' ? t('sleep.stopsIn', { time: remaining }) : timer.mode === 'end' ? t('sleep.stopsAtEnd') : t('sleep.stop')}
          </p>
          {[15, 30, 45, 60, 90].map((m) => (
            <MenuItem key={m} onClick={() => { p.setSleepTimer(m); toast(t('sleep.toastMinutes', { count: m })); close() }}>{t('sleep.minutes', { count: m })}</MenuItem>
          ))}
          <MenuItem onClick={() => { p.setSleepTimer('end'); toast(t('sleep.toastEnd')); close() }} checked={timer.mode === 'end'}>{t('sleep.endOfSong')}</MenuItem>
          {active && (
            <>
              <MenuSeparator />
              <MenuItem onClick={() => { p.setSleepTimer(null); close() }}>{t('sleep.off')}</MenuItem>
            </>
          )}
        </>
      )}
    </Menu>
  )
}
