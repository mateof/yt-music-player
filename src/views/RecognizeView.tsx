import { CSSProperties, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioWaveform, ListEnd, ListPlus, ListStart, Mic, MicOff, Play, RotateCcw, Search, Settings, Square } from 'lucide-react'
import axios from 'axios'
import { useApp } from '../context/AppContext'
import { usePlayer } from '../player/PlayerContext'
import { getErrorMessage, hiResThumb } from '../services/api'
import { ArtistLinks, SongDuration } from '../components/music'
import { ArtistNameLinks } from '../features/artist/artistLinks'
import { RecognizeResult, isRecordingSupported, recognizeAudio } from '../features/recognize/recognize'
import { RecorderError, useRecorder } from '../features/recognize/useRecorder'
import { Cover, EmptyState, PageTitle, Spinner } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { toast } from '../ui/toast'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { formatPercent } from '../i18n/format'
import { isNativeApp } from '../native/platform'
import { openAppSettings } from '../native/appSettings'
import '../features/recognize/recognize.css'

const RECORD_MS = 10_000

type Phase = 'idle' | 'recording' | 'uploading' | 'result' | 'error'

export function RecognizeView() {
  const { t } = useTranslation('recognize')
  const app = useApp()
  const player = usePlayer()
  const rec = useRecorder(RECORD_MS)
  const [phase, setPhase] = useState<Phase>('idle')
  const [result, setResult] = useState<RecognizeResult | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)
  const [pausedPlayer, setPausedPlayer] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)
  useDocumentTitle(t('title'))

  useEffect(() => () => abortRef.current?.abort(), [])

  const recorderErrorText = (e: RecorderError): string => ({
    permission: isNativeApp() ? t('errors.permissionApp') : t('errors.permission'),
    'no-device': t('errors.noDevice'),
    insecure: t('errors.insecure'),
    unsupported: t('errors.unsupported'),
    failed: t('errors.failed'),
  })[e]

  const start = async () => {
    setResult(null)
    setFailure(null)
    setNotConfigured(false)
    // Que nuestro propio reproductor no tape la música que se quiere reconocer
    const wasPlaying = player.playback.isPlaying
    if (wasPlaying) player.togglePlay()
    setPausedPlayer(wasPlaying)
    setPhase('recording')
    const blob = await rec.record()
    if (!blob) {
      setPhase('idle')
      return
    }
    setPhase('uploading')
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const r = await recognizeAudio(blob, ctrl.signal)
      setResult(r)
      setPhase('result')
      document.ariaNotify?.(r.match ? t('announce.found', { title: r.match.title, artist: r.match.artist }) : t('notFound.title'))
    } catch (e) {
      if (axios.isCancel(e)) return
      if (axios.isAxiosError(e) && e.response?.status === 501) setNotConfigured(true)
      setFailure(getErrorMessage(e, t('errors.failed')))
      setPhase('error')
    } finally {
      abortRef.current = null
    }
  }

  const cancel = () => {
    rec.cancel()
    abortRef.current?.abort()
    setPhase('idle')
  }

  useEffect(() => {
    if (rec.error && phase === 'recording') setPhase('idle')
  }, [rec.error, phase])

  if (app.health && !app.hasFeature('recognize')) {
    return (
      <div>
        <PageTitle>{t('title')}</PageTitle>
        <EmptyState icon={<AudioWaveform />} title={t('unavailable.title')}>{t('unavailable.body')}</EmptyState>
      </div>
    )
  }

  const supported = isRecordingSupported()
  const seconds = Math.ceil((RECORD_MS - rec.elapsed) / 1000)
  const percent = Math.round((rec.elapsed / RECORD_MS) * 100)
  const busy = phase === 'recording' || phase === 'uploading'
  const song = result?.song ?? null
  const match = result?.match ?? null

  return (
    <div className="max-w-3xl">
      <PageTitle subtitle={t('subtitle')}>{t('title')}</PageTitle>

      <section aria-labelledby="rec-h" className="card p-6 sm:p-8 flex flex-col items-center text-center gap-5">
        <h2 id="rec-h" className="sr-only">{t('recorder')}</h2>
        <div className="rec-ring-wrap">
          <progress
            className="rec-ring"
            max={100}
            value={phase === 'recording' ? percent : phase === 'uploading' ? 100 : 0}
            aria-label={t('progressLabel')}
            aria-valuetext={phase === 'recording' ? t('progressText', { seconds: Math.round(rec.elapsed / 1000), total: RECORD_MS / 1000 }) : undefined}
            style={{ '--value': phase === 'recording' ? percent : phase === 'uploading' ? 100 : 0 } as CSSProperties}
          />
          <div className="rec-ring-center" aria-hidden>
            <span className="rec-pulse grid place-items-center size-[72%]" style={{ scale: String(phase === 'recording' ? 0.85 + rec.level * 0.4 : 0.85) }}>
              {phase === 'uploading' ? (
                <Spinner className="size-12" label={t('uploading')} />
              ) : phase === 'recording' ? (
                <span className="font-display text-5xl font-extrabold tabular-nums">{seconds}</span>
              ) : (
                <Mic className="size-14 text-accent" />
              )}
            </span>
          </div>
        </div>

        {phase === 'recording' && (
          <div className="w-48" aria-hidden>
            <div className="h-1.5 rounded-full bg-fg/10 overflow-hidden">
              <div className="h-full bg-accent transition-[width] duration-100" style={{ width: `${Math.round(rec.level * 100)}%` }} />
            </div>
          </div>
        )}

        <p ref={statusRef} role="status" aria-live="polite" className="text-sm text-muted min-h-5">
          {phase === 'recording' ? (rec.status === 'requesting' ? t('requesting') : t('listening')) : phase === 'uploading' ? t('uploading') : rec.error ? '' : t('hint')}
        </p>
        {rec.error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-danger"><MicOff className="size-4 shrink-0" aria-hidden /> {recorderErrorText(rec.error)}</p>
        )}
        {/* En la app, si se denegó el permiso (Android deja de preguntar a la segunda), se activa desde sus ajustes */}
        {rec.error === 'permission' && isNativeApp() && (
          <button type="button" className="btn btn-secondary" onClick={() => { openAppSettings().catch(() => undefined) }}>
            <Settings className="size-4" aria-hidden /> {t('errors.openSettings')}
          </button>
        )}

        <div className="flex flex-wrap justify-center gap-2">
          {busy ? (
            <button type="button" className="btn btn-secondary" onClick={cancel}><Square className="size-4" aria-hidden /> {t('cancel')}</button>
          ) : (
            <button type="button" className="btn btn-primary h-12 px-6 text-base" onClick={start} disabled={!supported}>
              {phase === 'idle' ? <Mic className="size-5" aria-hidden /> : <RotateCcw className="size-5" aria-hidden />}
              {phase === 'idle' ? t('start') : t('retry')}
            </button>
          )}
        </div>
        {!supported && <p className="text-sm text-warning">{t('errors.unsupported')}</p>}
        {pausedPlayer && busy && <p className="text-xs text-subtle">{t('pausedPlayer')}</p>}
        <p className="text-xs text-subtle max-w-md">{t('privacy')}</p>
      </section>

      {phase === 'error' && failure && (
        <div role="alert" className="mt-6 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm">
          <p className="font-semibold">{notConfigured ? t('notConfigured.title') : t('errors.title')}</p>
          <p className="text-muted mt-1">{notConfigured ? t('notConfigured.body') : failure}</p>
        </div>
      )}

      {phase === 'result' && !match && (
        <div className="mt-6">
          <EmptyState icon={<AudioWaveform />} title={t('notFound.title')} action={<button type="button" className="btn btn-primary" onClick={start}><RotateCcw className="size-4" aria-hidden /> {t('retry')}</button>}>
            {t('notFound.body')}
          </EmptyState>
        </div>
      )}

      {phase === 'result' && match && (
        <section aria-labelledby="rec-result" className="mt-6 card p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t('result.eyebrow')}</p>
          <div className="mt-3 flex flex-col sm:flex-row gap-5 sm:items-center">
            <Cover src={hiResThumb(song?.thumbnail, 400)} size={160} rounded="rounded-2xl" className="size-32 sm:size-40 shadow-lift" priority />
            <div className="min-w-0 flex-1">
              <h2 id="rec-result" className="text-2xl sm:text-3xl font-extrabold line-clamp-2">{match.title}</h2>
              <p className="text-muted mt-1 truncate">{song ? <ArtistLinks song={song} /> : <ArtistNameLinks text={match.artist} />}{song && <SongDuration song={song} prefix=" · " />}</p>
              {match.album && <p className="text-sm text-subtle mt-0.5 truncate">{t('result.album', { album: match.album })}</p>}
              {match.score > 0 && <p className="mt-2 badge bg-surface2">{t('result.score', { value: formatPercent(match.score > 1 ? match.score / 100 : match.score) })}</p>}
            </div>
          </div>
          {song ? (
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => player.playSongs([song], 0)}><Play className="size-4 fill-current" aria-hidden /> {t('actions.play')}</button>
              <button type="button" className="btn btn-secondary" onClick={() => { player.playNextSongs([song]); toast(t('toast.playNext')) }}><ListStart className="size-4" aria-hidden /> {t('actions.playNext')}</button>
              <button type="button" className="btn btn-secondary" onClick={() => { player.addSongsToQueue([song]); toast(t('toast.queued')) }}><ListEnd className="size-4" aria-hidden /> {t('actions.addToQueue')}</button>
              <button type="button" className="btn btn-secondary" onClick={() => app.openAddToPlaylist(song)}><ListPlus className="size-4" aria-hidden /> {t('actions.addToPlaylist')}</button>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
              <p className="text-muted">{t('result.notOnYouTube')}</p>
              <TLink to={`/search?q=${encodeURIComponent(`${match.artist} ${match.title}`)}`} className="btn btn-secondary btn-sm"><Search className="size-4" aria-hidden /> {t('actions.search')}</TLink>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
