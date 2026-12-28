import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioQuality, getLocalQuality, getStreamQuality, isSongOffline } from '../../services/api'
import { formatBytes, formatNumber } from '../../i18n/format'
import { usePlayer } from '../../player/PlayerContext'
import { useAudioSettings } from '../../player/audioSettings'
import type { QueueItem } from '../../player/queue'
import { Dialog } from '../../ui/primitives'

// Por elemento, mientras dure la sesión. La fuente puede pasar de «YouTube» a «caché» al terminar de
// guardarse, pero el formato es el mismo (la caché guarda lo que se reenvía, sin recodificar).
const cache = new Map<string, AudioQuality | null>()

function keyOf(cur: QueueItem): string {
  return cur.kind === 'remote' ? `r:${cur.song.videoId}` : `l:${cur.playlist}/${cur.track.filename}`
}

function useAudioQuality(cur: QueueItem | null): AudioQuality | null {
  const key = cur ? keyOf(cur) : ''
  const [state, setState] = useState<{ key: string; q: AudioQuality | null }>({ key: '', q: null })
  useEffect(() => {
    if (!cur) return
    if (cache.has(key)) { setState({ key, q: cache.get(key) ?? null }); return }
    let alive = true
    const load = cur.kind === 'remote' ? getStreamQuality(cur.song.videoId) : getLocalQuality(cur.playlist, cur.track.filename)
    load
      .then((q) => { cache.set(key, q); if (alive) setState({ key, q }) })
      .catch(() => { if (alive) setState({ key, q: null }) }) // servidor antiguo o sin conexión: no se muestra
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state.q : null
}

/** «AAC-LC · 130 kbps» (o el contenedor si no se sabe el códec). */
function shortLabel(q: AudioQuality): string | null {
  const codec = q.codec ?? q.container?.toUpperCase() ?? null
  const rate = q.bitsPerSample && q.sampleRate
    ? `${q.bitsPerSample} bit/${formatNumber(q.sampleRate / 1000, { maximumFractionDigits: 1 })} kHz`
    : q.bitrateKbps ? `${q.bitrateKbps} kbps` : null
  return [codec, rate].filter(Boolean).join(' · ') || null
}

export function useQualityLabel(cur: QueueItem | null): string | null {
  const q = useAudioQuality(cur)
  return q ? shortLabel(q) : null
}

/**
 * Formato y calidad de lo que suena (bajo la barra de progreso). Al pulsarlo se ven los detalles:
 * de dónde sale el audio, formato, códec, tasa de bits, frecuencia, canales, tamaño y lo que la app
 * le aplica (normalización, ecualizador, velocidad).
 */
export function QualityBadge({ cur }: { cur: QueueItem }) {
  const { t } = useTranslation('player')
  const q = useAudioQuality(cur)
  const [open, setOpen] = useState(false)
  const label = q ? shortLabel(q) : null
  if (!q || !label) return null
  return (
    <>
      <button
        type="button"
        className="mx-auto mt-1 flex max-w-full items-center gap-1 truncate rounded-full border border-line/60 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted hover:text-fg hover:border-line"
        aria-haspopup="dialog"
        aria-label={t('quality.open', { label })}
        title={t('quality.title')}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('quality.title')}>
        <QualityDetails cur={cur} q={q} />
      </Dialog>
    </>
  )
}

function QualityDetails({ cur, q }: { cur: QueueItem; q: AudioQuality }) {
  const { t } = useTranslation('player')
  const p = usePlayer()
  const [settings] = useAudioSettings()
  const offline = cur.kind === 'remote' && isSongOffline(cur.song.videoId)
  const casting = p.castState === 'connected'

  const source = offline ? t('quality.sources.offline') : t(`quality.sources.${q.source}`)
  const channels = q.channels === 1 ? t('quality.mono') : q.channels === 2 ? t('quality.stereo') : q.channels ? t('quality.channelsN', { count: q.channels }) : null
  const rows: Array<[string, string | null]> = [
    [t('quality.source'), source],
    [t('quality.container'), q.container ? q.container.toUpperCase() : null],
    [t('quality.codec'), q.codec],
    [t('quality.bitrate'), q.bitrateKbps ? t('quality.kbps', { value: q.bitrateKbps }) : null],
    [t('quality.sampleRate'), q.sampleRate ? t('quality.khz', { value: formatNumber(q.sampleRate / 1000, { maximumFractionDigits: 1 }) }) : null],
    [t('quality.bitDepth'), q.bitsPerSample ? t('quality.bits', { value: q.bitsPerSample }) : null],
    [t('quality.channels'), channels],
    [t('quality.size'), q.sizeBytes ? formatBytes(q.sizeBytes) : null],
    [t('quality.youtubeFormat'), q.formatId ? `itag ${q.formatId}` : null],
  ]
  const processing = settings.processing && !casting
  const app: Array<[string, string]> = [
    [t('quality.normalize'), processing && settings.normalize ? t('quality.on') : t('quality.off')],
    [t('quality.eq'), processing && settings.eqEnabled ? t('quality.on') : t('quality.off')],
    [t('quality.speed'), `${formatNumber(p.playbackRate, { maximumFractionDigits: 2 })}×`],
  ]

  return (
    <div className="space-y-5 text-sm">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-fg tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle mb-2">{t('quality.inApp')}</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
          {app.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="text-fg tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {casting && <p className="mt-2 text-xs text-subtle">{t('quality.castNote')}</p>}
      </div>
      <p className="text-xs text-subtle">{t(q.source === 'local' ? 'quality.noteLocal' : 'quality.note')}</p>
    </div>
  )
}
