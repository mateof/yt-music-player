import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight, Check, CloudDownload, FileInput, FileUp, ListMusic, Pencil, Play, RotateCcw, Search, Trash2, X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePlayer } from '../player/PlayerContext'
import { SongDuration } from '../components/music'
import { Privacy, Song, createPlaylist, downloadPlaylistToServer, getErrorMessage, searchSongs } from '../services/api'
import { ImportTrack, ParsedImport, getMatch, looksLikeUrl, normalizeScore, parseImport, startMatch } from '../services/importer'
import { Cover, EmptyState, ErrorBox, PageTitle, Spinner } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { toast } from '../ui/toast'
import { formatNumber, formatPercent } from '../i18n/format'

type Step = 'input' | 'matching' | 'review'
type Mode = 'url' | 'text'
type Filter = 'all' | 'unmatched' | 'low'

interface Row {
  key: number
  source: ImportTrack
  match: Song | null
  /** 0..1; null = elegida a mano */
  score: number | null
}

const LOW_SCORE = 0.6
const POLL_MS = 1000

export function ImportView() {
  const { t } = useTranslation('importer')
  const app = useApp()
  useDocumentTitle(t('title'))
  const [step, setStep] = useState<Step>('input')
  const [parsed, setParsed] = useState<ParsedImport | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Al cambiar de paso, llevar el foco al encabezado del paso (teclado y lectores de pantalla)
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: false })
  }, [step])

  if (!app.hasFeature('import')) {
    return (
      <>
        <PageTitle eyebrow={t('eyebrow')}>{t('title')}</PageTitle>
        <EmptyState icon={<FileInput />} title={t('unsupported.title')}>{t('unsupported.body')}</EmptyState>
      </>
    )
  }

  const reset = () => {
    setParsed(null)
    setRows([])
    setStep('input')
  }

  return (
    <>
      <PageTitle eyebrow={t('eyebrow')} subtitle={t('subtitle')} actions={step !== 'input' ? <button type="button" className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw className="size-4" aria-hidden /> {t('restart')}</button> : undefined}>
        {t('title')}
      </PageTitle>
      <Steps step={step} />
      {step === 'input' && (
        <InputStep headingRef={headingRef} onParsed={(p) => { setParsed(p); setStep('matching') }} />
      )}
      {step === 'matching' && parsed && (
        <MatchingStep
          headingRef={headingRef}
          parsed={parsed}
          onDone={(results) => {
            setRows(results.map((r, i) => ({ key: i, source: r.source, match: r.match, score: normalizeScore(r.score) })))
            setStep('review')
          }}
          onCancel={reset}
        />
      )}
      {step === 'review' && parsed && (
        <ReviewStep headingRef={headingRef} parsed={parsed} rows={rows} setRows={setRows} onRestart={reset} />
      )}
    </>
  )
}

function Steps({ step }: { step: Step }) {
  const { t } = useTranslation('importer')
  const order: Step[] = ['input', 'matching', 'review']
  const idx = order.indexOf(step)
  return (
    <ol className="flex flex-wrap items-center gap-2 mb-6 text-sm" aria-label={t('steps.label')}>
      {order.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i === idx ? 'step' : undefined}>
          <span className={`grid place-items-center size-7 rounded-full text-xs font-bold ${i < idx ? 'bg-success/15 text-success' : i === idx ? 'bg-accent text-on-accent' : 'bg-surface2 text-muted'}`} aria-hidden>
            {i < idx ? <Check className="size-4" /> : i + 1}
          </span>
          <span className={i === idx ? 'font-semibold text-fg' : 'text-muted'}>
            {t(`steps.${s}`)}
            {i < idx && <span className="sr-only"> ({t('steps.completed')})</span>}
          </span>
          {i < order.length - 1 && <ArrowRight className="size-4 text-subtle" aria-hidden />}
        </li>
      ))}
    </ol>
  )
}

// ---------- Paso 1: origen ----------

function InputStep({ headingRef, onParsed }: { headingRef: React.RefObject<HTMLHeadingElement>; onParsed: (p: ParsedImport) => void }) {
  const { t } = useTranslation('importer')
  const [mode, setMode] = useState<Mode>('url')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setError(t('input.fileTooBig'))
      return
    }
    // Se lee en local y se envía como texto
    setText(await file.text())
    setFileName(file.name)
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = mode === 'url' ? url.trim() : text.trim()
    if (!value) {
      setError(mode === 'url' ? t('input.urlRequired') : t('input.textRequired'))
      ;(mode === 'url' ? urlRef.current : textRef.current)?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = mode === 'url' || looksLikeUrl(value) ? { url: value } : { text: value }
      const p = await parseImport(body)
      if (!p.tracks?.length) {
        setError(t('input.noTracks'))
        return
      }
      onParsed(p)
    } catch (err) {
      setError(getErrorMessage(err, t('errors.parse')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="imp-input-h" className="card p-5 sm:p-6 max-w-3xl space-y-5" noValidate>
      <div>
        <h2 id="imp-input-h" ref={headingRef} tabIndex={-1} className="text-lg font-bold outline-none">{t('input.title')}</h2>
        <p className="text-sm text-muted mt-0.5">{t('input.description')}</p>
      </div>
      <fieldset>
        <legend className="label">{t('input.mode')}</legend>
        <div className="flex flex-wrap gap-2">
          {(['url', 'text'] as Mode[]).map((m) => (
            <label key={m} className="chip cursor-pointer has-[:checked]:bg-fg has-[:checked]:text-bg has-[:checked]:border-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <input type="radio" name="mode" value={m} className="sr-only" checked={mode === m} onChange={() => { setMode(m); setError(null) }} />
              {m === 'url' ? t('input.modeUrl') : t('input.modeText')}
            </label>
          ))}
        </div>
      </fieldset>

      {mode === 'url' ? (
        <div>
          <label htmlFor="imp-url" className="label">{t('input.url')}</label>
          <input
            ref={urlRef}
            id="imp-url"
            name="url"
            type="url"
            inputMode="url"
            className="input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://open.spotify.com/playlist/…"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="imp-url-hint"
            aria-invalid={error ? true : undefined}
          />
          <p id="imp-url-hint" className="hint">{t('input.urlHint')}</p>
        </div>
      ) : (
        <div>
          <label htmlFor="imp-text" className="label">{t('input.text')}</label>
          <textarea
            ref={textRef}
            id="imp-text"
            name="text"
            className="input min-h-48 font-mono text-xs leading-relaxed"
            value={text}
            onChange={(e) => { setText(e.target.value); setFileName(null) }}
            placeholder={t('input.textPlaceholder')}
            spellCheck={false}
            aria-describedby="imp-text-hint"
            aria-invalid={error ? true : undefined}
          />
          <p id="imp-text-hint" className="hint">{t('input.textHint')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="btn btn-secondary btn-sm cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <FileUp className="size-4" aria-hidden /> {t('input.file')}
              <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="sr-only" onChange={onFile} />
            </label>
            {fileName && <span className="text-xs text-muted truncate">{t('input.fileLoaded', { name: fileName })}</span>}
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? <Spinner className="size-4 !text-current" /> : <Search className="size-4" aria-hidden />} {busy ? t('input.parsing') : t('input.submit')}
      </button>
    </form>
  )
}

// ---------- Paso 2: búsqueda de coincidencias ----------

function MatchingStep({ headingRef, parsed, onDone, onCancel }: {
  headingRef: React.RefObject<HTMLHeadingElement>
  parsed: ParsedImport
  onDone: (results: Array<{ source: ImportTrack; match: Song | null; score: number }>) => void
  onCancel: () => void
}) {
  const { t } = useTranslation('importer')
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(parsed.tracks.length)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    let cancelled = false
    let timer = 0
    setError(null)
    setDone(0)
    const poll = async (jobId: string) => {
      try {
        const job = await getMatch(jobId)
        if (cancelled) return
        setDone(job.done)
        if (job.total) setTotal(job.total)
        if (job.status === 'done') {
          onDoneRef.current(job.results)
          return
        }
        if (job.status === 'error') {
          setError(job.detail || t('errors.match'))
          return
        }
      } catch (e) {
        if (cancelled) return
        setError(getErrorMessage(e, t('errors.match')))
        return
      }
      timer = window.setTimeout(() => poll(jobId), POLL_MS)
    }
    startMatch(parsed.tracks)
      .then((id) => { if (!cancelled) poll(id) })
      .catch((e) => { if (!cancelled) setError(getErrorMessage(e, t('errors.match'))) })
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [parsed, attempt, t])

  const pct = total > 0 ? Math.min(1, done / total) : 0
  return (
    <section aria-labelledby="imp-match-h" className="card p-5 sm:p-6 max-w-3xl space-y-4">
      <div>
        <h2 id="imp-match-h" ref={headingRef} tabIndex={-1} className="text-lg font-bold outline-none">{t('matching.title', { name: parsed.name || t('create.defaultName') })}</h2>
        <p className="text-sm text-muted mt-0.5">{t(`source.${parsed.source}`)} · {t('tracks', { count: parsed.tracks.length })}</p>
      </div>
      {error ? (
        <ErrorBox onRetry={() => setAttempt((a) => a + 1)}>{error}</ErrorBox>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label={t('matching.progressLabel')}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={t('matching.progress', { done: formatNumber(done), total: formatNumber(total) })}
            className="h-2.5 rounded-full bg-fg/10 overflow-hidden"
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct * 100}%` }} />
          </div>
          <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
            <Spinner className="size-4" label={t('matching.progressLabel')} />
            {t('matching.progress', { done: formatNumber(done), total: formatNumber(total) })} · {formatPercent(pct)}
          </p>
          <p className="hint">{t('matching.hint')}</p>
        </>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}><X className="size-4" aria-hidden /> {t('matching.cancel')}</button>
    </section>
  )
}

// ---------- Paso 3: revisar y crear ----------

function ScoreBadge({ score }: { score: number | null }) {
  const { t } = useTranslation('importer')
  if (score === null) return <span className="badge bg-accent/15 text-accent"><Pencil className="size-3" aria-hidden /> {t('review.manual')}</span>
  const level = score >= 0.85 ? 'high' : score >= LOW_SCORE ? 'medium' : 'low'
  const cls = level === 'high' ? 'bg-success/15 text-success' : level === 'medium' ? 'bg-warning/15 text-warning' : 'bg-danger/15 text-danger'
  return <span className={`badge tabular-nums ${cls}`} title={t(`review.score.${level}`)}>{formatPercent(score)} <span className="sr-only">({t(`review.score.${level}`)})</span></span>
}

function ReviewStep({ headingRef, parsed, rows, setRows, onRestart }: {
  headingRef: React.RefObject<HTMLHeadingElement>
  parsed: ParsedImport
  rows: Row[]
  setRows: (fn: (r: Row[]) => Row[]) => void
  onRestart: () => void
}) {
  const { t } = useTranslation('importer')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<number | null>(null)
  const matched = rows.filter((r) => r.match)
  const unmatchedCount = rows.length - matched.length
  const lowCount = rows.filter((r) => r.match && r.score !== null && r.score < LOW_SCORE).length
  const visible = useMemo(() => rows.filter((r) => filter === 'all' || (filter === 'unmatched' ? !r.match : r.match && r.score !== null && r.score < LOW_SCORE)), [rows, filter])

  const update = (key: number, changes: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...changes } : r)))
  const remove = (key: number) => {
    const row = rows.find((r) => r.key === key)
    setRows((rs) => rs.filter((r) => r.key !== key))
    if (row) {
      toast(t('review.removed', { title: row.source.title }), 'info', {
        action: { label: t('review.undo'), onClick: () => setRows((rs) => [...rs, row].sort((a, b) => a.key - b.key)) },
      })
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
      <section aria-labelledby="imp-review-h" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 id="imp-review-h" ref={headingRef} tabIndex={-1} className="section-title outline-none">{t('review.title')}</h2>
            <p className="text-sm text-muted mt-1">{t('review.summary', { matched: formatNumber(matched.length), total: formatNumber(rows.length) })}</p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('review.filter')}>
            <button type="button" className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('review.filterAll', { count: rows.length })}</button>
            <button type="button" className="chip" aria-pressed={filter === 'unmatched'} onClick={() => setFilter('unmatched')} disabled={!unmatchedCount && filter !== 'unmatched'}>{t('review.filterUnmatched', { count: unmatchedCount })}</button>
            <button type="button" className="chip" aria-pressed={filter === 'low'} onClick={() => setFilter('low')} disabled={!lowCount && filter !== 'low'}>{t('review.filterLow', { count: lowCount })}</button>
          </div>
        </div>
        {visible.length === 0 ? (
          <p className="card p-6 text-center text-sm text-muted">{t('review.emptyFilter')}</p>
        ) : (
          <ul className="space-y-2">
            {visible.map((row) => (
              <ReviewRow
                key={row.key}
                row={row}
                editing={editing === row.key}
                onEdit={() => setEditing(editing === row.key ? null : row.key)}
                onPick={(song) => { update(row.key, { match: song, score: null }); setEditing(null) }}
                onRemove={() => remove(row.key)}
              />
            ))}
          </ul>
        )}
      </section>
      <CreateCard parsed={parsed} songs={matched.map((r) => r.match as Song)} onRestart={onRestart} />
    </div>
  )
}

function ReviewRow({ row, editing, onEdit, onPick, onRemove }: { row: Row; editing: boolean; onEdit: () => void; onPick: (s: Song) => void; onRemove: () => void }) {
  const { t } = useTranslation('importer')
  const player = usePlayer()
  const src = row.source
  const label = `${src.artist ? `${src.artist} – ` : ''}${src.title}`
  return (
    <li className="card p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)_auto] sm:items-center">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">{t('review.original')}</p>
          <p className="truncate text-sm font-semibold">{src.title}</p>
          <p className="truncate text-xs text-muted">{[src.artist, src.album].filter(Boolean).join(' · ')}</p>
        </div>
        <ArrowRight className="hidden sm:block size-4 text-subtle" aria-hidden />
        <div className="min-w-0 flex items-center gap-3">
          {row.match ? (
            <>
              <Cover src={row.match.thumbnail} size={48} rounded="rounded-lg" className="size-12 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{row.match.title}</p>
                <p className="truncate text-xs text-muted">{row.match.artist}<SongDuration song={row.match} prefix=" · " /></p>
              </div>
              <ScoreBadge score={row.score} />
            </>
          ) : (
            <p className="text-sm text-danger">{t('review.noMatch')}</p>
          )}
        </div>
        <div className="flex items-center gap-0.5 justify-end">
          {row.match && (
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => player.playSongs([row.match as Song], 0)} aria-label={t('review.preview', { title: row.match.title })} title={t('review.previewShort')}>
              <Play className="size-4" aria-hidden />
            </button>
          )}
          <button type="button" className="icon-btn icon-btn-sm" onClick={onEdit} aria-expanded={editing} aria-label={t('review.change', { title: label })} title={t('review.changeShort')}>
            <Pencil className="size-4" aria-hidden />
          </button>
          <button type="button" className="icon-btn icon-btn-sm hover:text-danger" onClick={onRemove} aria-label={t('review.remove', { title: label })} title={t('review.removeShort')}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      {editing && <MatchPicker initial={`${src.artist} ${src.title}`.trim()} onPick={onPick} />}
    </li>
  )
}

function MatchPicker({ initial, onPick }: { initial: string; onPick: (s: Song) => void }) {
  const { t } = useTranslation('importer')
  const [q, setQ] = useState(initial)
  const [results, setResults] = useState<Song[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const seq = useRef(0)

  const run = async (query: string) => {
    if (!query.trim()) return
    const id = ++seq.current
    setLoading(true)
    setError(null)
    try {
      const r = await searchSongs(query.trim())
      if (id === seq.current) setResults(r)
    } catch (e) {
      if (id === seq.current) setError(getErrorMessage(e, t('errors.search')))
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }

  useEffect(() => {
    inputRef.current?.focus()
    run(initial)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mt-3 border-t border-line/60 pt-3">
      <form role="search" onSubmit={(e) => { e.preventDefault(); run(q) }} className="flex gap-2">
        <label htmlFor={`imp-pick-${initial}`} className="sr-only">{t('review.searchLabel')}</label>
        <input ref={inputRef} id={`imp-pick-${initial}`} type="search" className="input flex-1" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        <button type="submit" className="btn btn-secondary shrink-0" disabled={loading} aria-label={t('review.search')}>{loading ? <Spinner className="size-4" /> : <Search className="size-4" aria-hidden />}</button>
      </form>
      <div className="sr-only" aria-live="polite">{results ? t('review.resultsCount', { count: results.length }) : ''}</div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      {results && results.length === 0 && <p className="mt-2 text-sm text-muted">{t('review.noResults')}</p>}
      {results && results.length > 0 && (
        <ul className="mt-2 space-y-0.5 max-h-72 overflow-y-auto overscroll-contain">
          {results.slice(0, 10).map((s) => (
            <li key={s.videoId} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-surface2/60">
              <Cover src={s.thumbnail} size={40} rounded="rounded-md" className="size-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{s.title}</p>
                <p className="truncate text-xs text-muted">{s.artist}<SongDuration song={s} prefix=" · " /></p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={() => onPick(s)} aria-label={t('review.pick', { title: s.title, artist: s.artist })}>
                <Check className="size-4" aria-hidden /> {t('review.pickShort')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CreateCard({ parsed, songs, onRestart }: { parsed: ParsedImport; songs: Song[]; onRestart: () => void }) {
  const { t } = useTranslation('importer')
  const app = useApp()
  const player = usePlayer()
  // Para texto/CSV el servidor propone un nombre genérico en español: usar el del idioma de la interfaz
  const [title, setTitle] = useState((parsed.source === 'text' || parsed.source === 'csv' ? '' : parsed.name) || t('create.defaultName'))
  const [privacy, setPrivacy] = useState<Privacy>('PRIVATE')
  const [busy, setBusy] = useState<'yt' | 'server' | null>(null)
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const empty = songs.length === 0

  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!app.isAuthenticated) {
      app.requestLogin()
      return
    }
    setBusy('yt')
    setError(null)
    try {
      const r = await createPlaylist(title.trim() || parsed.name, t('create.description', { source: t(`source.${parsed.source}`) }), privacy, songs.map((s) => s.videoId))
      setCreated({ id: r.playlist.playlistId, title: r.playlist.title })
      toast(t('create.created', { title: r.playlist.title }), 'success')
    } catch (err) {
      setError(getErrorMessage(err, t('errors.create')))
    } finally {
      setBusy(null)
    }
  }

  const download = async () => {
    setBusy('server')
    setError(null)
    try {
      await downloadPlaylistToServer(title.trim() || parsed.name, songs.map((s) => ({ videoId: s.videoId, title: s.title, artist: s.artist })))
      setDownloaded(true)
      toast(t('create.downloadStarted', { title: title.trim() || parsed.name }), 'success')
    } catch (err) {
      setError(getErrorMessage(err, t('errors.download')))
    } finally {
      setBusy(null)
    }
  }

  return (
    <aside className="xl:sticky xl:top-24">
      <form onSubmit={create} aria-labelledby="imp-create-h" className="card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><ListMusic className="size-5" /></span>
          <div>
            <h2 id="imp-create-h" className="text-lg font-bold">{t('create.title')}</h2>
            <p className="text-sm text-muted mt-0.5">{t('tracks', { count: songs.length })}</p>
          </div>
        </div>
        <div>
          <label htmlFor="imp-title" className="label">{t('create.name')}</label>
          <input id="imp-title" name="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
        </div>
        <div>
          <label htmlFor="imp-privacy" className="label">{t('create.privacy')}</label>
          <select id="imp-privacy" name="privacy" className="input" value={privacy} onChange={(e) => setPrivacy(e.target.value as Privacy)}>
            <option value="PRIVATE">{t('create.private')}</option>
            <option value="UNLISTED">{t('create.unlisted')}</option>
            <option value="PUBLIC">{t('create.public')}</option>
          </select>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-col gap-2">
          <button type="submit" className="btn btn-primary" disabled={empty || busy !== null || !!created}>
            {busy === 'yt' ? <Spinner className="size-4 !text-current" /> : <ListMusic className="size-4" aria-hidden />} {app.isAuthenticated ? t('create.submit') : t('create.loginFirst')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={download} disabled={empty || busy !== null || downloaded}>
            {busy === 'server' ? <Spinner className="size-4" /> : <CloudDownload className="size-4" aria-hidden />} {t('create.download')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => player.playSongs(songs, 0)} disabled={empty}>
            <Play className="size-4" aria-hidden /> {t('create.playAll')}
          </button>
        </div>
        <div aria-live="polite" className="space-y-2 empty:hidden">
          {created && (
            <p className="rounded-xl bg-success/10 border border-success/40 p-3 text-sm">
              {t('create.createdShort')}{' '}
              <TLink to={`/library/playlist/${encodeURIComponent(created.id)}`} className="font-semibold underline">{t('create.open', { title: created.title })}</TLink>
            </p>
          )}
          {downloaded && (
            <p className="rounded-xl bg-success/10 border border-success/40 p-3 text-sm">
              {t('create.downloadStartedShort')}{' '}
              <TLink to="/downloads" className="font-semibold underline">{t('create.viewDownloads')}</TLink>
            </p>
          )}
        </div>
        {(created || downloaded) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRestart}><RotateCcw className="size-4" aria-hidden /> {t('create.another')}</button>
        )}
      </form>
    </aside>
  )
}
