import { useEffect, useState } from 'react'
import {
  Cast, Heart, Moon, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX,
} from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { getErrorMessage, rateSong, formatTime } from '../../services/api'
import { useApp } from '../../context/AppContext'
import { Menu, MenuItem, MenuSeparator, Slider, Spinner } from '../../ui/primitives'
import { toast } from '../../ui/toast'

export function PlayPauseButton({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const p = usePlayer()
  const { isPlaying, isLoading } = p.playback
  const cls = size === 'lg' ? 'size-16 [&_svg]:size-7' : 'size-11 [&_svg]:size-5'
  return (
    <button
      type="button"
      onClick={p.togglePlay}
      disabled={!p.current}
      className={`relative grid place-items-center rounded-full bg-fg text-bg shadow-soft transition-[scale,opacity] hover:scale-105 active:scale-95 disabled:opacity-40 ${cls}`}
      aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
    >
      {isLoading && isPlaying ? <Spinner className="size-6 !text-bg" label="Preparando audio" /> : isPlaying ? <Pause className="fill-current" aria-hidden /> : <Play className="fill-current ml-0.5" aria-hidden />}
    </button>
  )
}

export function TransportControls({ size = 'md', showShuffleRepeat = true }: { size?: 'md' | 'lg'; showShuffleRepeat?: boolean }) {
  const p = usePlayer()
  const { queue } = p
  const big = size === 'lg'
  const btn = big ? 'icon-btn size-12 [&_svg]:size-6' : 'icon-btn [&_svg]:size-5'
  return (
    <div className={`flex items-center justify-center ${big ? 'gap-4 sm:gap-6' : 'gap-1 sm:gap-2'}`}>
      {showShuffleRepeat && (
        <button type="button" className={btn} onClick={p.toggleShuffle} aria-pressed={queue.shuffle} aria-label="Aleatorio" title="Aleatorio">
          <Shuffle aria-hidden />
        </button>
      )}
      <button type="button" className={btn} onClick={p.previous} disabled={!p.hasPrevious} aria-label="Anterior" title="Anterior (Mayús+←)">
        <SkipBack className="fill-current" aria-hidden />
      </button>
      <PlayPauseButton size={size} />
      <button type="button" className={btn} onClick={p.next} disabled={!p.hasNext} aria-label="Siguiente" title="Siguiente (Mayús+→)">
        <SkipForward className="fill-current" aria-hidden />
      </button>
      {showShuffleRepeat && (
        <button
          type="button"
          className={btn}
          onClick={p.cycleRepeat}
          aria-pressed={queue.repeat !== 'off'}
          aria-label={queue.repeat === 'one' ? 'Repetir una' : queue.repeat === 'all' ? 'Repetir todo' : 'Repetir desactivado'}
          title="Repetir"
        >
          {queue.repeat === 'one' ? <Repeat1 aria-hidden /> : <Repeat aria-hidden />}
        </button>
      )}
    </div>
  )
}

/** Barra de progreso: arrastrar no salta hasta soltar (evita peticiones Range en cada píxel). */
export function ProgressBar({ compact = false }: { compact?: boolean }) {
  const p = usePlayer()
  const { currentTime, duration } = p.playback
  const [dragValue, setDragValue] = useState<number | null>(null)
  const max = isFinite(duration) && duration > 0 ? duration : 0
  const value = dragValue ?? Math.min(currentTime, max || currentTime)

  const commitSeek = () => {
    if (dragValue !== null) p.seek(dragValue)
    setDragValue(null)
  }

  return (
    <div className={`flex items-center gap-3 ${compact ? 'text-[11px]' : 'text-xs'} tabular-nums text-muted`}>
      <span className="w-10 text-right">{formatTime(value)}</span>
      <Slider
        min={0}
        max={max || 1}
        step={0.1}
        value={value}
        onChange={setDragValue}
        onPointerUp={commitSeek}
        onKeyUp={commitSeek}
        onBlur={commitSeek}
        label="Posición"
        valueText={`${formatTime(value)} de ${formatTime(max)}`}
        disabled={!p.current || !max}
        className="flex-1"
      />
      <span className="w-10">{formatTime(max)}</span>
    </div>
  )
}

export function VolumeControl({ className = '' }: { className?: string }) {
  const p = usePlayer()
  const { volume, muted } = p.playback
  const v = muted ? 0 : volume
  const Icon = v === 0 ? VolumeX : v < 0.5 ? Volume1 : Volume2
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button type="button" className="icon-btn icon-btn-sm" onClick={p.toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'} aria-pressed={muted} title="Silenciar (M)">
        <Icon className="size-5" aria-hidden />
      </button>
      <Slider min={0} max={100} value={Math.round(v * 100)} onChange={(n) => p.setVolume(n / 100)} label="Volumen" valueText={`${Math.round(v * 100)} %`} className="w-24" />
    </div>
  )
}

export function LikeButton({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const p = usePlayer()
  const app = useApp()
  const song = p.currentSong
  if (!song) return null
  const rating = p.ratings[song.videoId] ?? song.likeStatus ?? 'INDIFFERENT'
  const liked = rating === 'LIKE'
  const toggle = async () => {
    if (!app.isAuthenticated) return app.requestLogin()
    const next = liked ? 'INDIFFERENT' : 'LIKE'
    p.setRating(song.videoId, next)
    try {
      await rateSong(song.videoId, next)
    } catch (e) {
      p.setRating(song.videoId, rating)
      toast(getErrorMessage(e, 'No se pudo valorar la canción'), 'error')
    }
  }
  return (
    <button type="button" className={className} onClick={toggle} aria-pressed={liked} aria-label={liked ? 'Quitar de Me gusta' : 'Me gusta'} title="Me gusta">
      <Heart className={`size-5 ${liked ? 'fill-current text-accent' : ''}`} aria-hidden />
    </button>
  )
}

export function CastButton({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const p = usePlayer()
  if (!p.castSupported || p.castState === 'unavailable') return null
  const connected = p.castState === 'connected'
  return (
    <button type="button" className={className} onClick={() => p.promptCast()} aria-pressed={connected} aria-label={connected ? 'Enviando a otro dispositivo' : 'Enviar a un dispositivo (Chromecast/AirPlay)'} title="Enviar a un dispositivo">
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
  const p = usePlayer()
  const t = p.sleepTimer
  const remaining = useCountdown(t.mode === 'time' ? t.endsAt : null)
  const active = t.mode !== 'off'
  return (
    <Menu
      label="Temporizador de apagado"
      triggerClassName={`icon-btn icon-btn-sm ${active ? 'text-accent' : ''}`}
      trigger={<span className="relative"><Moon className="size-5" aria-hidden />{active && <span className="sr-only">activo</span>}</span>}
    >
      {(close) => (
        <>
          <p className="px-3 py-1.5 text-xs text-muted">
            {t.mode === 'time' ? `Se detendrá en ${remaining}` : t.mode === 'end' ? 'Se detendrá al final de la canción' : 'Detener la reproducción…'}
          </p>
          {[15, 30, 45, 60, 90].map((m) => (
            <MenuItem key={m} onClick={() => { p.setSleepTimer(m); toast(`Temporizador: ${m} min`); close() }}>{m} minutos</MenuItem>
          ))}
          <MenuItem onClick={() => { p.setSleepTimer('end'); toast('Se detendrá al terminar la canción'); close() }} checked={t.mode === 'end'}>Al final de la canción</MenuItem>
          {active && (
            <>
              <MenuSeparator />
              <MenuItem onClick={() => { p.setSleepTimer(null); close() }}>Desactivar</MenuItem>
            </>
          )}
        </>
      )}
    </Menu>
  )
}
