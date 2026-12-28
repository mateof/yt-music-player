import { useRef, type ChangeEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { formatTime } from '../../../services/api'
import { angleAt, playedRatio, ringValue } from './skins'
import type { SeekInput } from './useSeekDrag'
import { useTurn } from './useTurn'

export interface FaceProps {
  cueId: string
  cover: string | null
  title: string
  artist: ReactNode
  artistText: string
  place: ReactNode
  details: ReactNode
  tech: string
  index: number
  total: number
  isPlaying: boolean
  isLoading: boolean
  hasPrevious: boolean
  hasNext: boolean
  position: number
  duration: number
  buffered: number
  seekInput: SeekInput
  seek: (seconds: number) => void
  volume: number
  setVolume: (volume: number) => void
  toggleMute: () => void
  shuffle: boolean
  toggleShuffle: () => void
  repeat: 'off' | 'one' | 'all'
  cycleRepeat: () => void
  previous: () => void
  next: () => void
  togglePlay: () => void
  showQueue: () => void
  showInfo: () => void
  like: ReactNode
  bar: ReactNode
  tools: ReactNode
  panel: ReactNode
  queue: ReactNode
  video: ReactNode
  swipeRef: (el: HTMLDivElement | null) => void
}

export type P = { p: FaceProps }

function Key({ label, onClick, on, disabled, children, className = '' }: { label: string; onClick: () => void; on?: boolean; disabled?: boolean; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={`face-key ${on ? 'is-on' : ''} ${className}`}
    >
      {children}
    </button>
  )
}

export function PlayKey({ p, className = '' }: P & { className?: string }) {
  const { t } = useTranslation('player')
  return (
    <button
      type="button"
      data-part="play"
      data-on={p.isPlaying}
      aria-label={p.isPlaying ? t('controls.pause') : t('controls.play')}
      aria-busy={p.isLoading}
      onClick={(e) => {
        e.stopPropagation()
        p.togglePlay()
      }}
      className={`face-play ${className}`}
    >
      {p.isLoading ? <div className="w-1/2 aspect-square border-[3px] rounded-full spin" /> : p.isPlaying ? <Pause fill="currentColor" aria-hidden /> : <Play fill="currentColor" aria-hidden />}
    </button>
  )
}

export function PreviousKey({ p }: P) {
  const { t } = useTranslation('player')
  return (
    <Key label={t('controls.previous')} onClick={p.previous} disabled={!p.hasPrevious}>
      <SkipBack className="w-7 h-7" fill="currentColor" aria-hidden />
    </Key>
  )
}

export function NextKey({ p }: P) {
  const { t } = useTranslation('player')
  return (
    <Key label={t('controls.next')} onClick={p.next} disabled={!p.hasNext}>
      <SkipForward className="w-7 h-7" fill="currentColor" aria-hidden />
    </Key>
  )
}

export function ShuffleKey({ p }: P) {
  const { t } = useTranslation('player')
  return (
    <Key label={t('controls.shuffle')} on={p.shuffle} onClick={p.toggleShuffle}>
      <Shuffle className="w-5 h-5" aria-hidden />
    </Key>
  )
}

export function RepeatKey({ p }: P) {
  const { t } = useTranslation('player')
  const label = p.repeat === 'one' ? t('controls.repeatOne') : p.repeat === 'all' ? t('controls.repeatAll') : t('controls.repeatOff')
  return (
    <Key label={label} on={p.repeat !== 'off'} onClick={p.cycleRepeat}>
      {p.repeat === 'one' ? <Repeat1 className="w-5 h-5" aria-hidden /> : <Repeat className="w-5 h-5" aria-hidden />}
    </Key>
  )
}

export function Modes({ p }: P) {
  return (
    <div data-part="controls" className="face-row">
      <ShuffleKey p={p} />
      <RepeatKey p={p} />
    </div>
  )
}

export function Transport({ p, play = true }: P & { play?: boolean }) {
  return (
    <div data-part="controls" className="face-row">
      <ShuffleKey p={p} />
      <PreviousKey p={p} />
      {play && <PlayKey p={p} />}
      <NextKey p={p} />
      <RepeatKey p={p} />
    </div>
  )
}

function useSeekLabels(p: FaceProps) {
  const { t } = useTranslation('player')
  return {
    'aria-label': t('controls.position'),
    'aria-valuetext': t('controls.positionValue', { current: formatTime(p.position), total: formatTime(p.duration) }),
  }
}

export function SeekBar({ p }: P) {
  const labels = useSeekLabels(p)
  const percent = (seconds: number) => `${playedRatio(seconds, p.duration) * 100}%`
  return (
    <div data-part="seek" className="face-seek">
      <div className="face-track">
        <div className="face-loaded" style={{ width: percent(p.buffered) }} />
        <div className="face-played" style={{ width: percent(p.position) }} />
      </div>
      <input type="range" min={0} max={p.duration || 1} step={0.1} disabled={!p.duration} {...labels} {...p.seekInput} className="relative w-full track-transparent" />
    </div>
  )
}

export function Times({ p }: P) {
  return (
    <div className="flex justify-between text-xs text-muted tabular-nums">
      <span>{formatTime(p.position)}</span>
      <span>{formatTime(p.duration)}</span>
    </div>
  )
}

export function SeekRing({ p }: P) {
  const labels = useSeekLabels(p)
  const last = useRef<number | null>(null)
  const length = 2 * Math.PI * 95
  const played = playedRatio(p.position, p.duration)
  const move = (e: PointerEvent<SVGCircleElement>) => {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const ratio = ringValue(angleAt(e.clientX, e.clientY, box), last.current)
    last.current = ratio
    p.seekInput.onChange({ target: { value: String(ratio * p.duration) } } as ChangeEvent<HTMLInputElement>)
  }
  return (
    <>
      <input type="range" min={0} max={p.duration || 1} step={0.1} disabled={!p.duration} {...labels} {...p.seekInput} className="sr-only peer" />
      <svg viewBox="0 0 200 200" className="face-ring absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
        <g fill="none" transform="rotate(-90 100 100)">
          <circle cx={100} cy={100} r={95} stroke="var(--sk-line)" strokeWidth={3} />
          <circle cx={100} cy={100} r={95} stroke="var(--sk-accent)" strokeWidth={4} strokeDasharray={`${length * played} ${length}`} />
          <circle cx={195} cy={100} r={5} fill="var(--sk-accent)" stroke="none" transform={`rotate(${played * 360} 100 100)`} />
        </g>
        <circle
          cx={100}
          cy={100}
          r={94}
          fill="none"
          stroke="transparent"
          strokeWidth={16}
          data-no-swipe
          className="cursor-pointer touch-none"
          style={{ pointerEvents: 'stroke' }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (!p.duration) return
            e.currentTarget.setPointerCapture(e.pointerId)
            last.current = null
            p.seekInput.onPointerDown()
            move(e)
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
          }}
        />
      </svg>
    </>
  )
}

export function VolumeBar({ p }: P) {
  const { t } = useTranslation('player')
  return (
    <div data-part="volume" className="flex items-center gap-2 min-w-0">
      <button type="button" onClick={p.toggleMute} aria-label={p.volume === 0 ? t('controls.unmute') : t('controls.mute')} className="p-2 -ml-2 text-muted">
        {p.volume === 0 ? <VolumeX className="w-5 h-5" aria-hidden /> : <Volume2 className="w-5 h-5" aria-hidden />}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={p.volume}
        aria-label={t('controls.volume')}
        aria-valuetext={t('controls.volumeValue', { percent: Math.round(p.volume * 100) })}
        onChange={(e) => p.setVolume(parseFloat(e.target.value))}
        className="flex-1 min-w-0"
      />
    </div>
  )
}

export function VolumeFader({ p }: P) {
  const { t } = useTranslation('player')
  return (
    <input
      type="range"
      min={0}
      max={1}
      step={0.01}
      value={p.volume}
      aria-label={t('controls.volume')}
      aria-orientation="vertical"
      aria-valuetext={t('controls.volumeValue', { percent: Math.round(p.volume * 100) })}
      onChange={(e) => p.setVolume(parseFloat(e.target.value))}
      onClick={(e) => e.stopPropagation()}
      className="face-fader"
    />
  )
}

function useVolumeTurn(p: FaceProps) {
  const volume = useRef(0)
  return useTurn((degrees, first) => {
    if (first) volume.current = p.volume
    volume.current = Math.min(1, Math.max(0, volume.current + degrees / 270))
    p.setVolume(volume.current)
  })
}

const VOLUME_STEPS: Record<string, number> = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }

export function Knob({ p }: P) {
  const { t } = useTranslation('player')
  const turn = useVolumeTurn(p)
  const onKeyDown = (e: KeyboardEvent) => {
    const step = VOLUME_STEPS[e.key]
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    p.setVolume(Math.min(1, Math.max(0, p.volume + step)))
  }
  return (
    <div className="face-knob">
      <div
        {...turn}
        role="slider"
        tabIndex={0}
        aria-label={t('controls.volume')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p.volume * 100)}
        onKeyDown={onKeyDown}
        className="face-knob-cap touch-none"
      >
        <div className="absolute inset-0" style={{ transform: `rotate(${-135 + p.volume * 270}deg)` }}>
          <i />
        </div>
      </div>
      <span aria-hidden>{t('controls.volume')}</span>
    </div>
  )
}

export function Wheel({ p }: P) {
  const { t } = useTranslation('player')
  const turn = useVolumeTurn(p)
  return (
    <div {...turn} className="pocket-wheel touch-none">
      <Key label={t('tabs.queue')} onClick={p.showQueue} className="top-0 inset-x-1/4 wheel-end text-base font-bold tracking-wider">
        MENU
      </Key>
      <Key label={t('controls.previous')} onClick={p.previous} disabled={!p.hasPrevious} className="left-0 inset-y-1/4 w-[34%]">
        <SkipBack className="w-7 h-7" fill="currentColor" aria-hidden />
      </Key>
      <Key label={t('controls.next')} onClick={p.next} disabled={!p.hasNext} className="right-0 inset-y-1/4 w-[34%]">
        <SkipForward className="w-7 h-7" fill="currentColor" aria-hidden />
      </Key>
      <Key label={p.isPlaying ? t('controls.pause') : t('controls.play')} onClick={p.togglePlay} className="bottom-0 inset-x-1/4 wheel-end">
        <span className={`flex ${p.isLoading ? 'animate-pulse' : ''}`}>
          <Play className="w-6 h-6" fill="currentColor" aria-hidden />
          <Pause className="w-6 h-6" fill="currentColor" aria-hidden />
        </span>
      </Key>
      <Key label={t('credits.open')} onClick={p.showInfo} className="pocket-centre inset-[33%]">
        {null}
      </Key>
    </div>
  )
}

export function Info({ p, align = 'left' }: P & { align?: 'left' | 'center' }) {
  return (
    <div data-part="info" className="flex items-center gap-2 min-w-0">
      {align === 'center' && <span className="w-10 shrink-0" aria-hidden />}
      <div className={`flex-1 min-w-0 ${align === 'center' ? 'text-center' : ''}`}>
        <p className="text-[11px] text-muted truncate">
          {p.place}
          {p.total > 1 && (
            <span className="tabular-nums">
              {' · '}
              {p.index + 1}/{p.total}
            </span>
          )}
        </p>
        <h1 className="text-xl font-bold text-fg truncate" title={p.title}>
          {p.title}
        </h1>
        <p className="text-sm text-fg truncate">{p.artist}</p>
        <div className="face-details">{p.details}</div>
      </div>
      {p.like}
    </div>
  )
}

export function Panel({ p }: P) {
  return <div className="flex-1 min-h-0 flex flex-col">{p.panel}</div>
}

export function Stage({ p, ratio = 1, className = '', children }: P & { ratio?: number; className?: string; children: ReactNode }) {
  if (p.panel) return <Panel p={p} />
  if (p.video) return <div className="face-stage-video">{p.video}</div>
  return (
    <div className={`face-stage ${className}`}>
      <div
        ref={p.swipeRef}
        onClick={p.showInfo}
        className="relative cursor-pointer select-none touch-pan-y"
        style={{ width: `min(100cqw, ${ratio * 100}cqh)`, aspectRatio: ratio }}
      >
        {children}
      </div>
    </div>
  )
}
