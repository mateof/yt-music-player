import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, CheckCircle2, CircleAlert, Download, FileAudio, Link2, Music, RefreshCw, Stethoscope, XCircle } from 'lucide-react'
import { getErrorMessage } from '../../services/api'
import { formatBytes, formatDateTime, formatDuration, formatPercent, timeAgo } from '../../i18n/format'
import { Spinner } from '../../ui/primitives'
import { ActivityOp, ActivitySnapshot, CheckResult, checkVideo, getActivity, parseVideoId, reasonText } from './activity'

const FAST_MS = 1500
const SLOW_MS = 4000
const KIND_ICON = { extract: Link2, download: Download, mp3: FileAudio, stream: Music } as const

function Progress({ op }: { op: ActivityOp }) {
  const { t } = useTranslation('status')
  const frac = op.total && op.downloaded != null ? Math.min(1, op.downloaded / op.total) : null
  const phase = op.phase ?? 'extracting'
  return (
    <div className="mt-1.5">
      <div
        className="h-1.5 rounded-full bg-fg/10 overflow-hidden"
        role="progressbar"
        aria-label={t(`activity.phase.${phase}`)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={frac != null ? Math.round(frac * 100) : undefined}
      >
        {frac != null && phase === 'downloading'
          ? <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${frac * 100}%` }} />
          : <div className="h-full w-1/3 rounded-full bg-accent/70 animate-[indeterminate_1.4s_ease-in-out_infinite]" />}
      </div>
      <p className="mt-1 text-xs text-muted tabular-nums flex flex-wrap gap-x-2">
        <span>{t(`activity.phase.${phase}`)}{op.phase === 'processing' && op.detail ? ` (${op.detail})` : ''}</span>
        {frac != null && <span>{formatPercent(frac)}</span>}
        {op.downloaded != null && op.phase === 'downloading' && <span>{formatBytes(op.downloaded)}{op.total ? ` / ${formatBytes(op.total)}` : ''}</span>}
        {op.speed ? <span>{t('activity.speed', { value: formatBytes(op.speed) })}</span> : null}
        {op.eta != null && op.eta > 0 && <span>{t('activity.eta', { value: formatDuration(op.eta, 'narrow', true) })}</span>}
        <span>{t('activity.elapsed', { value: formatDuration(Math.max(1, Math.round(op.elapsed)), 'narrow', true) })}</span>
      </p>
    </div>
  )
}

function OpTitle({ op }: { op: ActivityOp }) {
  const { t } = useTranslation('status')
  const Icon = KIND_ICON[op.kind] ?? Music
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{op.title || op.videoId}</span>
        <span className="text-muted"> · {t(`activity.kind.${op.kind}`)}</span>
      </span>
    </span>
  )
}

function CheckBox({ result }: { result: CheckResult }) {
  const { t } = useTranslation('status')
  return result.ok ? (
    <p role="status" className="mt-2 flex items-start gap-2 rounded-xl bg-success/10 p-2.5 text-sm">
      <CheckCircle2 className="size-4 mt-0.5 shrink-0 text-success" aria-hidden />
      <span>{t('activity.check.ok', { title: result.title || result.videoId })}{result.cached ? ` ${t('activity.check.cached')}` : ''}</span>
    </p>
  ) : (
    <div role="alert" className="mt-2 rounded-xl bg-danger/10 p-2.5 text-sm">
      <p className="flex items-start gap-2 font-medium"><XCircle className="size-4 mt-0.5 shrink-0 text-danger" aria-hidden /> {reasonText(result.reason)}</p>
      {result.error && <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-xs text-muted">{result.error}</pre>}
    </div>
  )
}

/**
 * Lo que está haciendo yt-dlp en el servidor: extracciones y descargas en curso (con progreso,
 * velocidad y tiempo restante), las últimas terminadas y por qué falló cada una. Permite probar
 * una canción concreta para ver si YouTube la sirve.
 */
export function ActivityPanel({ initialVideo }: { initialVideo?: string | null }) {
  const { t } = useTranslation('status')
  const [snap, setSnap] = useState<ActivitySnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'failed' | 'downloads'>('all')
  const [input, setInput] = useState(initialVideo ?? '')
  const [checking, setChecking] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, CheckResult>>({})
  const [inputResult, setInputResult] = useState<CheckResult | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    try {
      setSnap(await getActivity())
      setError(null)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }, [])

  // Refresco rápido mientras hay algo en curso; lento si no. Solo con la pestaña visible.
  const busy = (snap?.active.length ?? 0) > 0
  const loaded = snap !== null
  useEffect(() => {
    let stopped = false
    const tick = async () => {
      if (document.visibilityState === 'visible') await load()
      if (!stopped) timer.current = window.setTimeout(tick, busy ? FAST_MS : SLOW_MS)
    }
    timer.current = window.setTimeout(tick, loaded ? (busy ? FAST_MS : SLOW_MS) : 0)
    return () => {
      stopped = true
      window.clearTimeout(timer.current)
    }
  }, [busy, load, loaded])

  const runCheck = useCallback(async (videoId: string, fromInput = false) => {
    setChecking(videoId)
    if (fromInput) setInputResult(null)
    try {
      const r = await checkVideo(videoId)
      if (fromInput) setInputResult(r)
      else setChecks((c) => ({ ...c, [videoId]: r }))
    } catch (e) {
      const r: CheckResult = { ok: false, videoId, reason: 'other', error: getErrorMessage(e) }
      if (fromInput) setInputResult(r)
      else setChecks((c) => ({ ...c, [videoId]: r }))
    } finally {
      setChecking(null)
      load()
    }
  }, [load])

  // Desde el reproductor: /status?section=activity&video=<id> → se prueba al entrar
  const autoChecked = useRef(false)
  useEffect(() => {
    const id = initialVideo ? parseVideoId(initialVideo) : null
    if (id && !autoChecked.current) {
      autoChecked.current = true
      runCheck(id, true)
    }
  }, [initialVideo, runCheck])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const id = parseVideoId(input)
    if (!id) {
      setInputResult({ ok: false, videoId: input, reason: 'other', error: t('activity.check.invalid') })
      return
    }
    runCheck(id, true)
  }

  const recent = useMemo(() => {
    const list = snap?.recent ?? []
    if (filter === 'failed') return list.filter((o) => o.status === 'failed')
    if (filter === 'downloads') return list.filter((o) => o.kind !== 'extract')
    return list
  }, [snap, filter])

  return (
    <section id="status-activity" className="card p-5 scroll-mt-24 min-w-0 lg:col-span-2" aria-label={t('activity.title')}>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <span className="grid place-items-center size-9 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><Activity className="size-5" /></span>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-bold">{t('activity.title')}</h2>
          {snap && (
            <p className="text-xs text-muted">
              {t('activity.counters', { ok: snap.counters.ok, failed: snap.counters.failed })}
            </p>
          )}
        </div>
        <button type="button" className="icon-btn icon-btn-sm" onClick={() => load()} aria-label={t('refresh')} title={t('refresh')}>
          <RefreshCw className="size-4" aria-hidden />
        </button>
      </div>

      <p className="text-sm text-muted mb-3">{t('activity.intro')}</p>

      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="activity-check">{t('activity.check.label')}</label>
        <input
          id="activity-check"
          className="input flex-1 min-w-0 basis-56"
          placeholder={t('activity.check.placeholder')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="btn btn-secondary" disabled={!input.trim() || !!checking}>
          {checking && checking === parseVideoId(input) ? <Spinner className="size-4" /> : <Stethoscope className="size-4" aria-hidden />} {t('activity.check.button')}
        </button>
      </form>
      {inputResult && <CheckBox result={inputResult} />}

      {error && !snap && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
      {!snap && !error && <div className="grid place-items-center py-8"><Spinner className="size-6" /></div>}

      {snap && (
        <>
          <h3 className="mt-5 mb-2 text-sm font-semibold flex items-center gap-2">
            {t('activity.active', { count: snap.active.length })}
            {busy && <Spinner className="size-3.5" />}
          </h3>
          {snap.active.length === 0 ? <p className="text-sm text-muted">{t('activity.idle')}</p> : (
            <ul className="space-y-2" aria-live="polite">
              {snap.active.map((op) => (
                <li key={op.id} className="rounded-xl bg-surface2/70 px-3 py-2 text-sm">
                  <OpTitle op={op} />
                  <Progress op={op} />
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold flex-1">{t('activity.recent')}</h3>
            <select className="input !w-auto !py-1.5 text-sm" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label={t('activity.filter')}>
              <option value="all">{t('activity.filters.all')}</option>
              <option value="failed">{t('activity.filters.failed', { count: snap.recent.filter((o) => o.status === 'failed').length })}</option>
              <option value="downloads">{t('activity.filters.downloads')}</option>
            </select>
          </div>
          {recent.length === 0 ? <p className="text-sm text-muted">{t('activity.none')}</p> : (
            <ul className="space-y-1.5 max-h-[28rem] overflow-y-auto overscroll-contain pr-1">
              {recent.map((op) => {
                const failed = op.status === 'failed'
                const when = (op.finished ?? op.started) * 1000
                const check = checks[op.videoId]
                return (
                  <li key={op.id}>
                    <details className="group rounded-xl bg-surface2/60 open:bg-surface2" open={failed && !!check}>
                      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm list-none [&::-webkit-details-marker]:hidden">
                        {failed
                          ? <CircleAlert className="size-4 shrink-0 text-danger" aria-label={t('activity.failed')} />
                          : <CheckCircle2 className="size-4 shrink-0 text-success" aria-label={t('activity.done')} />}
                        <OpTitle op={op} />
                        {failed && <span className="badge shrink-0 bg-danger/15 text-danger max-sm:hidden">{reasonText(op.reason)}</span>}
                        <time dateTime={new Date(when).toISOString()} className="shrink-0 text-xs text-muted" title={formatDateTime(when)}>{timeAgo(when)}</time>
                      </summary>
                      <div className="px-3 pb-3 text-xs text-muted space-y-1.5">
                        <p>
                          <code>{op.videoId}</code>
                          {' · '}{t('activity.took', { value: formatDuration(Math.max(1, Math.round(op.elapsed)), 'narrow', true) })}
                          {op.downloaded ? ` · ${formatBytes(op.downloaded)}` : ''}
                          {!failed && op.detail ? ` · ${op.detail}` : ''}
                        </p>
                        {failed && (
                          <>
                            <p className="font-medium text-fg/90 sm:hidden">{reasonText(op.reason)}</p>
                            <p className="text-fg/80">{t(`activity.hints.${op.reason ?? 'other'}`, { defaultValue: t('activity.hints.other') })}</p>
                            {op.error && <pre className="whitespace-pre-wrap break-words font-mono text-fg/90">{op.error}</pre>}
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button type="button" className="btn btn-secondary btn-sm" disabled={!!checking} onClick={() => runCheck(op.videoId)}>
                                {checking === op.videoId ? <Spinner className="size-3.5" /> : <Stethoscope className="size-3.5" aria-hidden />} {t('activity.check.retry')}
                              </button>
                              <a className="btn btn-ghost btn-sm" href={`https://music.youtube.com/watch?v=${op.videoId}`} target="_blank" rel="noreferrer">
                                <Link2 className="size-3.5" aria-hidden /> {t('activity.openYoutube')}
                              </a>
                            </div>
                            {check && <CheckBox result={check} />}
                          </>
                        )}
                      </div>
                    </details>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
