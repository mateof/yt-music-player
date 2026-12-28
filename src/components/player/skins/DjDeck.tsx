import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../../player/PlayerContext'
import { formatTime } from '../../../services/api'
import { setHotCue, setMainCue, useCues } from './cues'
import { Scratch } from './scratch'
import { CoverShape, Layer, Spin } from './PlayerSkin'
import { Info, Knob, Modes, NextKey, PreviousKey, SeekBar, Stage, Times, type FaceProps, type P } from './parts'
import { angleAt, playedRatio, tempoLabel, turnBy } from './skins'
import { useTurn } from './useTurn'
import { LOW_MID_HIGH, useLevels } from './useLevels'
import './dj.css'

export type DjModel = 'deckblue' | 'deckgreen'

const JOG_SECONDS = 15
const PLATTER_SECONDS = 1.8
const HOLD_MS = 120
const PAD_COLOURS = ['#22c55e', '#f97316', '#3b82f6', '#eab308', '#ec4899', '#06b6d4', '#a855f7', '#ef4444']
const WAVE = { width: 640, height: 112, step: 4 }
const WAVE_COLOURS: Record<DjModel, string[]> = {
  deckblue: ['#1d6ff2', '#f59e0b', '#ffffff'],
  deckgreen: ['#2563eb', '#22c55e', '#f8fafc']
}

function LiveWave({ p, model }: P & { model: DjModel }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const history = useRef<number[][]>([])
  const lastSample = useRef(0)
  useLevels(p.isPlaying, LOW_MID_HIGH, 25, (levels, now) => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || now - lastSample.current < 24) return
    lastSample.current = now
    if (levels.some((l) => l > 0)) history.current.push([...levels])
    history.current = history.current.slice(-WAVE.width / WAVE.step)
    ctx.clearRect(0, 0, WAVE.width, WAVE.height)
    const start = WAVE.width - history.current.length * WAVE.step
    ;[1, 0.72, 0.5].forEach((scale, band) => {
      ctx.fillStyle = WAVE_COLOURS[model][band]
      history.current.forEach((sample, i) => {
        const h = Math.max(2, sample[band] ** 1.6 * scale * WAVE.height)
        ctx.fillRect(start + i * WAVE.step, (WAVE.height - h) / 2, WAVE.step - 1, h)
      })
    })
  })
  return (
    <div className="dj-wave" aria-hidden>
      <canvas ref={canvas} width={WAVE.width} height={WAVE.height} />
    </div>
  )
}

function LedMeter({ active }: { active: boolean }) {
  const lit = useRef<(HTMLElement | null)[]>([])
  useLevels(active, LOW_MID_HIGH, 60, (levels) => {
    ;[levels[0], (levels[1] + levels[2]) / 2].forEach((level, i) => {
      const el = lit.current[i]
      if (el) el.style.clipPath = `inset(${100 - (Math.round(Math.min(1, level * 1.15) * 12) / 12) * 100}% 0 0 0)`
    })
  })
  return (
    <div className="dj-meter" aria-hidden>
      {[0, 1].map((i) => (
        <span key={i}>
          <i
            ref={(el) => {
              lit.current[i] = el
            }}
            style={{ clipPath: 'inset(100% 0 0 0)' }}
          />
        </span>
      ))}
    </div>
  )
}

function useScratch(p: FaceProps, turned: (degrees: number) => void) {
  const [held, setHeld] = useState(false)
  const hand = useRef<{ angle: number; degrees: number; moved: number; holding: boolean; timer: number } | null>(null)
  const wasHeld = useRef(false)
  const { analyser } = usePlayer()
  const [scratch] = useState(() => new Scratch())
  const { isPlaying } = p

  useEffect(() => {
    const stop = () => {
      if (document.hidden) scratch.release()
    }
    document.addEventListener('visibilitychange', stop)
    return () => {
      document.removeEventListener('visibilitychange', stop)
      window.clearTimeout(hand.current?.timer)
      scratch.detach()
    }
  }, [scratch])
  useEffect(() => {
    void scratch.attach(analyser(), isPlaying)
    scratch.setPlaying(isPlaying)
  }, [scratch, analyser, isPlaying])

  const angleOf = (e: PointerEvent<HTMLDivElement>) => angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
  const end = () => {
    const h = hand.current
    hand.current = null
    if (!h) return
    clearTimeout(h.timer)
    if (!h.holding) return
    scratch.release()
    setHeld(false)
    if (!p.isPlaying && h.degrees !== 0) p.seek(Math.min(p.duration, Math.max(0, p.position + (h.degrees / 360) * PLATTER_SECONDS)))
  }
  return {
    held,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        wasHeld.current = false
        const el = e.currentTarget
        const h = { angle: angleOf(e), degrees: 0, moved: 0, holding: false, timer: 0 }
        const hold = () => {
          if (hand.current !== h || h.holding || !scratch.hold()) return
          h.holding = wasHeld.current = true
          el.setPointerCapture(e.pointerId)
          setHeld(true)
        }
        h.timer = window.setTimeout(hold, HOLD_MS)
        hand.current = h
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const h = hand.current
        if (!h) return
        const angle = angleOf(e)
        const step = turnBy(h.angle, angle)
        h.angle = angle
        h.moved += step
        if (!h.holding) {
          if (Math.abs(h.moved) < 4 || !scratch.hold()) return
          clearTimeout(h.timer)
          h.holding = wasHeld.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          setHeld(true)
        }
        e.stopPropagation()
        h.degrees += step
        turned(step)
        scratch.move((h.degrees / 360) * PLATTER_SECONDS)
      },
      onPointerUp: end,
      onPointerCancel: end,
      onClick: (e: React.MouseEvent) => {
        if (wasHeld.current) e.stopPropagation()
      }
    }
  }
}

function Jog({ p, model }: P & { model: DjModel }) {
  const glow = useRef<HTMLDivElement>(null)
  const plate = useRef<HTMLDivElement>(null)
  const target = useRef(0)
  const angle = useRef(0)
  const rotate = (degrees: number) => {
    angle.current += degrees
    if (plate.current) plate.current.style.transform = `rotate(${angle.current}deg)`
  }
  const scratch = useScratch(p, rotate)
  useLevels(p.isPlaying, LOW_MID_HIGH, 110, ([low]) => {
    if (glow.current) glow.current.style.opacity = String(p.isPlaying ? 0.45 + 0.55 * low : 0.3)
  })
  const turn = useTurn((step, first) => {
    if (!p.duration) return
    if (first) {
      target.current = p.position
      p.seekInput.onPointerDown()
    }
    target.current = Math.min(p.duration, Math.max(0, target.current + (step / 360) * JOG_SECONDS))
    rotate(step)
    p.seekInput.onChange({ target: { value: String(target.current) } } as ChangeEvent<HTMLInputElement>)
  })
  return (
    <div {...turn} className="dj-jog touch-none">
      <div ref={glow} className="dj-ring" />
      <div ref={plate} className="dj-plate">
        <Spin on={p.isPlaying && !scratch.held} seconds={1.8} ramp={scratch.held ? 60 : 500}>
          <Layer size={200}>
            {Array.from({ length: model === 'deckblue' ? 20 : 12 }, (_, i) => (
              <circle
                key={i}
                cx={100}
                cy={model === 'deckblue' ? 9 : 14}
                r={model === 'deckblue' ? 4.5 : 6}
                fill="#000000"
                fillOpacity={0.45}
                transform={`rotate(${i * (model === 'deckblue' ? 18 : 30)} 100 100)`}
              />
            ))}
            {model === 'deckgreen' && <CoverShape cover={p.cover} x={50} y={50} width={100} shape={<circle cx={100} cy={100} r={50} />} />}
            <rect x={98} y={model === 'deckblue' ? 20 : 26} width={4} height={model === 'deckblue' ? 34 : 22} rx={2} fill="var(--sk-accent)" />
          </Layer>
        </Spin>
      </div>
      {model === 'deckblue' && (
        <div className="dj-jog-screen">
          <Layer size={200}>
            <CoverShape cover={p.cover} x={30} y={30} width={140} shape={<circle cx={100} cy={100} r={66} />} />
            <circle cx={100} cy={100} r={84} fill="none" stroke="#1f2937" strokeWidth={9} />
            <circle
              cx={100}
              cy={100}
              r={84}
              fill="none"
              stroke="var(--sk-accent)"
              strokeWidth={9}
              transform="rotate(-90 100 100)"
              strokeDasharray={`${2 * Math.PI * 84 * playedRatio(p.position, p.duration)} 999`}
            />
          </Layer>
        </div>
      )}
      <div {...scratch.handlers} className="dj-touch touch-none" />
    </div>
  )
}

function Tempo() {
  const { t } = useTranslation('skins')
  const { playbackRate, setPlaybackRate } = usePlayer()
  const set = (value: number) => setPlaybackRate(Math.round(value * 100) / 100)
  return (
    <div className="dj-tempo">
      <span className="tabular-nums" aria-hidden>
        {tempoLabel(playbackRate)}
      </span>
      <input
        type="range"
        min={0.84}
        max={1.16}
        step={0.01}
        value={playbackRate}
        aria-label={t('dj.tempo')}
        aria-orientation="vertical"
        aria-valuetext={tempoLabel(playbackRate)}
        onChange={(e) => set(parseFloat(e.target.value))}
        className="dj-fader"
      />
      <button type="button" onClick={() => set(1)} data-lit={playbackRate === 1} className="dj-small" aria-label={t('dj.resetTempo')}>
        RESET
      </button>
    </div>
  )
}

function HotCues({ p }: P) {
  const id = p.cueId
  const { t } = useTranslation('skins')
  const { hot } = useCues(id)
  const [clearing, setClearing] = useState(false)
  const press = (pad: number) => {
    const point = hot[pad]
    if (clearing) {
      setHotCue(id, pad, null)
      setClearing(false)
    } else if (point === null) {
      setHotCue(id, pad, p.position)
    } else {
      p.seek(point)
      if (!p.isPlaying) p.togglePlay()
    }
  }
  return (
    <div className="dj-pads" role="group" aria-label={t('dj.hotCues')}>
      {hot.map((point, i) => {
        const name = 'ABCDEFGH'[i]
        return (
          <button
            key={name}
            type="button"
            onClick={() => press(i)}
            data-lit={point !== null}
            data-clearing={clearing && point !== null}
            style={{ '--pad': PAD_COLOURS[i] } as React.CSSProperties}
            aria-label={point === null ? t('dj.setHot', { name }) : clearing ? t('dj.clearHot', { name }) : t('dj.hot', { name, time: formatTime(point) })}
          >
            <b>{name}</b>
            <small className="tabular-nums">{point === null ? '' : formatTime(point)}</small>
          </button>
        )
      })}
      <button type="button" onClick={() => setClearing(!clearing)} aria-pressed={clearing} data-lit={clearing} className="dj-small dj-clear" aria-label={t('dj.clearOne')}>
        DEL
      </button>
    </div>
  )
}

function CueAndPlay({ p }: P) {
  const id = p.cueId
  const { t } = useTranslation('skins')
  const { t: player } = useTranslation('player')
  const { main } = useCues(id)
  const cue = () => {
    if (p.isPlaying) {
      p.togglePlay()
      p.seek(main)
    } else {
      setMainCue(id, p.position)
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={cue}
        className="dj-cue"
        data-lit={!p.isPlaying}
        aria-label={p.isPlaying ? t('dj.backToCue', { time: formatTime(main) }) : t('dj.setCue')}
      >
        CUE
      </button>
      <button type="button" onClick={p.togglePlay} aria-busy={p.isLoading} className="dj-play" data-lit={p.isPlaying} aria-label={p.isPlaying ? player('controls.pause') : player('controls.play')}>
        <Play fill="currentColor" aria-hidden />
        <Pause fill="currentColor" aria-hidden />
      </button>
    </>
  )
}

function CueMarks({ p }: P) {
  const { main, hot } = useCues(p.cueId)
  const left = (seconds: number) => `${playedRatio(seconds, p.duration) * 100}%`
  return (
    <div className="relative h-2" aria-hidden>
      {main > 0 && <i className="dj-mark" style={{ left: left(main), color: '#f59e0b' }} />}
      {hot.map((point, i) => point !== null && <i key={i} className="dj-mark" style={{ left: left(point), color: PAD_COLOURS[i] }} />)}
    </div>
  )
}

export function DjFace({ p, model }: P & { model: DjModel }) {
  const pads = (
    <div className="face-extra">
      <HotCues p={p} />
    </div>
  )
  return (
    <>
      <div data-part="panel" className="face-lcd dj-screen">
        <Info p={p} />
        <div className="face-extra">
          <LiveWave p={p} model={model} />
          <CueMarks p={p} />
          <SeekBar p={p} />
          <Times p={p} />
        </div>
      </div>
      {model === 'deckblue' && pads}
      <div className="flex-1 min-h-0 flex gap-2">
        <Stage p={p}>
          <Jog p={p} model={model} />
        </Stage>
        {!p.panel && <Tempo />}
      </div>
      {model === 'deckgreen' && pads}
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 space-y-1">
          <div data-part="controls" className="face-row gap-1">
            <CueAndPlay p={p} />
            <PreviousKey p={p} />
            <NextKey p={p} />
          </div>
          <Modes p={p} />
        </div>
        <LedMeter active={p.isPlaying} />
        <Knob p={p} />
      </div>
    </>
  )
}
