import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { useTranslation } from 'react-i18next'
import {
  Copy, LogOut, Music2, PartyPopper, Pause, Play, Plus, QrCode, Search, Share2, ThumbsDown, ThumbsUp, Trash2, TriangleAlert, Users, WifiOff,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useParty } from '../features/party/PartyProvider'
import { Song, formatTime, getBackendUrl, getErrorMessage, isMixedContent } from '../services/api'
import {
  GuestIdentity, GuestPartyClient, PARTY_CODE_RE, Party, PartyItem, PartySuggestions, getGuestIdentity, getLastGuestName, httpStatus,
  isPrivateHost, normalizePartyCode, partyInviteUrl, partyItemSeconds, setGuestIdentity, setLastGuestName, sortPartyQueue,
} from '../services/party'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { SongDuration } from '../components/music'
import { Cover, EmptyState, ErrorBox, PageTitle, Spinner, Switch, copyText } from '../ui/primitives'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { toast } from '../ui/toast'
import { formatNumber, timeAgo } from '../i18n/format'
import { PreviewButton } from '../features/preview/PreviewButton'
import { releasePreview, startPreview, stopPreview } from '../features/preview/preview'
import { useHold } from '../ui/useHold'

// ======================================================================
// Piezas comunes
// ======================================================================

/** Mensaje de error para invitados: el `detail` del servidor si lo hay (p. ej. límite por invitado); si no, el aviso de límite o el genérico. */
function guestError(e: unknown, fallback: string, rateLimitedText: string): string {
  const detail = axios.isAxiosError(e) ? (e.response?.data as { detail?: unknown } | undefined)?.detail : undefined
  if (typeof detail === 'string' && detail) return detail
  if (httpStatus(e) === 429) return rateLimitedText
  return getErrorMessage(e, fallback)
}

function itemDuration(item: PartyItem): string | null {
  const s = partyItemSeconds(item.duration)
  return s > 0 ? formatTime(s) : null
}

function NowPlayingCard({ item, label }: { item: PartyItem | null; label: string }) {
  const { t } = useTranslation('party')
  return (
    <section aria-labelledby="party-now" className="card p-4 sm:p-5">
      <h2 id="party-now" className="text-xs font-semibold uppercase tracking-[0.14em] text-accent mb-3">{label}</h2>
      {item ? (
        <div className="flex items-center gap-4">
          <Cover src={item.thumbnail} size={96} rounded="rounded-2xl" className="size-20 sm:size-24 shrink-0 shadow-soft" />
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-bold truncate">{item.title}</p>
            <p className="text-sm text-muted truncate">{item.artist}{itemDuration(item) && <span className="tabular-nums"> · {itemDuration(item)}</span>}</p>
            {item.added_by && <p className="text-xs text-subtle mt-1 truncate">{t('queue.addedBy', { name: item.added_by })}</p>}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">{t('nowPlaying.none')}</p>
      )}
    </section>
  )
}

function QueueRow({ item, position, children }: { item: PartyItem; position: number; children?: React.ReactNode }) {
  const { t } = useTranslation('party')
  const dur = itemDuration(item)
  return (
    <li className="flex items-center gap-3 rounded-2xl p-2 hover:bg-surface2/60 transition-colors">
      <span className="w-6 text-center text-xs font-semibold text-subtle tabular-nums" aria-hidden>{position}</span>
      <Cover src={item.thumbnail} size={48} rounded="rounded-lg" className="size-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{item.title}</p>
        <p className="truncate text-xs text-muted">
          {item.artist}
          {dur && <span className="tabular-nums"> · {dur}</span>}
          {item.added_by && <span> · {t('queue.addedBy', { name: item.added_by })}</span>}
        </p>
      </div>
      {children}
    </li>
  )
}

function VotesBadge({ votes }: { votes: number }) {
  const { t } = useTranslation('party')
  return (
    <span className={`badge tabular-nums ${votes > 0 ? 'bg-success/15 text-success' : votes < 0 ? 'bg-danger/15 text-danger' : 'bg-surface2 text-muted'}`} aria-label={t('queue.votes', { count: votes })}>
      {votes > 0 ? `+${formatNumber(votes)}` : formatNumber(votes)}
    </span>
  )
}

// ======================================================================
// Anfitrión
// ======================================================================

export function PartyHostView() {
  const { t } = useTranslation('party')
  const app = useApp()
  const party = useParty()
  useDocumentTitle(t('host.title'))

  if (!app.hasFeature('party')) {
    return (
      <>
        <PageTitle eyebrow={t('eyebrow')}>{t('host.title')}</PageTitle>
        <EmptyState icon={<PartyPopper />} title={t('unsupported.title')}>{t('unsupported.body')}</EmptyState>
      </>
    )
  }
  if (party.loading && !party.party) return <div className="grid place-items-center py-20"><Spinner className="size-7" /></div>
  return party.party ? <HostDashboard party={party.party} /> : <CreatePartyForm />
}

function CreatePartyForm() {
  const { t } = useTranslation('party')
  const party = useParty()
  const app = useApp()
  const [name, setName] = useState('')
  const [allowSearch, setAllowSearch] = useState(true)
  const [maxPerGuest, setMaxPerGuest] = useState('10')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const maxId = useId()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const max = Math.max(1, Math.min(100, parseInt(maxPerGuest, 10) || 10))
    setBusy(true)
    setError(null)
    try {
      await party.create({ name: name.trim() || undefined, allow_guests_search: allowSearch, max_per_guest: max })
      toast(t('host.created'), 'success')
    } catch (err) {
      setError(getErrorMessage(err, t('errors.create')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle eyebrow={t('eyebrow')} subtitle={t('host.subtitle')}>{t('host.title')}</PageTitle>
      <form onSubmit={submit} aria-labelledby="party-create-h" className="card p-5 sm:p-6 max-w-xl space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><PartyPopper className="size-5" /></span>
          <div>
            <h2 id="party-create-h" className="text-lg font-bold">{t('create.title')}</h2>
            <p className="text-sm text-muted mt-0.5">{t('create.description')}</p>
          </div>
        </div>
        <div>
          <label htmlFor="party-name" className="label">{t('create.name')}</label>
          <input id="party-name" name="name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t('create.namePlaceholder', { user: app.me?.name || t('create.defaultHost') })} autoComplete="off" />
        </div>
        <Switch checked={allowSearch} onChange={setAllowSearch} label={t('create.allowSearch')} description={t('create.allowSearchHint')} />
        <div>
          <label htmlFor={maxId} className="label">{t('create.maxPerGuest')}</label>
          <input id={maxId} name="max_per_guest" className="input max-w-32" type="text" inputMode="numeric" pattern="[0-9]{1,3}" value={maxPerGuest} onChange={(e) => setMaxPerGuest(e.target.value)} aria-describedby={`${maxId}-hint`} required />
          <p id={`${maxId}-hint`} className="hint">{t('create.maxPerGuestHint')}</p>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Spinner className="size-4 !text-current" /> : <PartyPopper className="size-4" aria-hidden />} {t('create.submit')}</button>
      </form>
    </>
  )
}

function InviteQr({ url }: { url: string }) {
  const { t } = useTranslation('party')
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    setFailed(false)
    // QR generado en local (no se envía el enlace a ningún servicio externo)
    import('qrcode')
      .then((QR) => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }))
      .then((svg) => { if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
    }
  }, [url])
  if (failed) return <div className="grid place-items-center size-56 rounded-2xl bg-surface2 text-muted"><QrCode className="size-10" aria-hidden /></div>
  if (!src) return <div className="skeleton size-56 rounded-2xl" aria-busy="true" aria-label={t('host.qrLoading')} />
  return <img src={src} width={224} height={224} alt={t('host.qrAlt')} className="size-56 rounded-2xl bg-white p-3 shadow-soft" />
}

function HostDashboard({ party }: { party: Party }) {
  const { t } = useTranslation('party')
  const host = useParty()
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [busy, setBusy] = useState(false)
  const invite = partyInviteUrl(party.code, getBackendUrl())
  const queue = useMemo(() => sortPartyQueue(party.queue), [party.queue])
  const canShare = typeof navigator.share === 'function'
  const serverHost = (() => { try { return new URL(getBackendUrl()).hostname } catch { return '' } })()
  const localServer = isPrivateHost(serverHost)

  const copy = async () => {
    toast((await copyText(invite)) ? t('host.linkCopied') : t('host.copyFailed'), 'info')
  }
  const share = async () => {
    try {
      await navigator.share({ title: party.name, text: t('host.shareText', { name: party.name }), url: invite })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      copy()
    }
  }
  const toggleAutoplay = async () => {
    if (host.autoplay) {
      host.stopAutoplay()
      return
    }
    setBusy(true)
    try {
      await host.startAutoplay()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle
        eyebrow={t('eyebrow')}
        subtitle={t('host.guests', { count: party.guests_count })}
        actions={
          <>
            <button type="button" className={`btn ${host.autoplay ? 'btn-secondary' : 'btn-primary'}`} onClick={toggleAutoplay} disabled={busy} aria-pressed={host.autoplay}>
              {busy ? <Spinner className="size-4 !text-current" /> : host.autoplay ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {host.autoplay ? t('host.stopAutoplay') : t('host.startAutoplay')}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmEnd(true)}><LogOut className="size-4" aria-hidden /> {t('host.end')}</button>
          </>
        }
      >
        {party.name}
      </PageTitle>

      {host.autoplay && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 p-3 text-sm">
          <PartyPopper className="size-4 text-accent shrink-0" aria-hidden /> {t('host.autoplayHint')}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] items-start">
        <section aria-labelledby="party-invite" className="card p-5 flex flex-col items-center text-center gap-4">
          <h2 id="party-invite" className="text-lg font-bold">{t('host.invite')}</h2>
          <InviteQr url={invite} />
          <div>
            <p className="text-xs text-muted">{t('host.code')}</p>
            <p className="font-mono text-3xl font-extrabold tracking-[0.3em] pl-[0.3em]" aria-label={t('host.codeSpoken', { code: party.code.split('').join(' ') })}>{party.code}</p>
          </div>
          <div className="w-full">
            <label htmlFor="party-link" className="sr-only">{t('host.link')}</label>
            <input id="party-link" className="input text-xs font-mono" readOnly value={invite} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={copy}><Copy className="size-4" aria-hidden /> {t('host.copyLink')}</button>
            {canShare && <button type="button" className="btn btn-secondary btn-sm" onClick={share}><Share2 className="size-4" aria-hidden /> {t('host.share')}</button>}
          </div>
          {localServer && <p className="hint text-warning flex gap-1.5 text-left"><TriangleAlert className="size-4 shrink-0" aria-hidden /> {t('host.localServerWarning')}</p>}
          <p className="hint text-left">{t('host.reachHint', { server: serverHost || getBackendUrl() })}</p>
          <p className="text-xs text-subtle flex items-center gap-1.5"><Users className="size-4" aria-hidden /> {t('host.guests', { count: party.guests_count })} · {timeAgo(party.created_at)}</p>
        </section>

        <div className="space-y-6 min-w-0">
          <NowPlayingCard item={party.now_playing} label={t('nowPlaying.title')} />
          <section aria-labelledby="party-queue" className="card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 id="party-queue" className="text-lg font-bold">{t('queue.title')}</h2>
              <span className="text-xs text-muted">{t('queue.count', { count: queue.length })}</span>
            </div>
            {queue.length === 0 ? (
              <p className="text-sm text-muted py-6 text-center">{t('queue.emptyHost')}</p>
            ) : (
              <ol className="space-y-0.5" aria-label={t('queue.title')}>
                {queue.map((item, i) => (
                  <QueueRow key={item.id} item={item} position={i + 1}>
                    <VotesBadge votes={item.votes} />
                    <button type="button" className="icon-btn icon-btn-sm text-muted hover:text-danger" onClick={() => host.remove(item.id)} aria-label={t('queue.remove', { title: item.title })} title={t('queue.removeShort')}>
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </QueueRow>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        onConfirm={async () => {
          try {
            await host.end()
            toast(t('host.ended'), 'success')
          } catch (e) {
            toast(getErrorMessage(e, t('errors.end')), 'error')
          }
        }}
        title={t('host.endConfirmTitle')}
        confirmLabel={t('host.end')}
        danger
      >
        {t('host.endConfirmBody')}
      </ConfirmDialog>
    </>
  )
}

// ======================================================================
// Invitado (página pública: solo servidor + código, sin token)
// ======================================================================

const GUEST_POLL_MS = 3000
const GUEST_BACKOFF_MS = 10000

type GuestStatus = 'loading' | 'ready' | 'ended' | 'error'

export function PartyGuestView() {
  const { t } = useTranslation('party')
  const params = useParams()
  const [sp] = useSearchParams()
  const code = normalizePartyCode(params.code || '')
  const server = (sp.get('server') || '').trim()
  const validLink = PARTY_CODE_RE.test(code) && /^https?:\/\//i.test(server)

  const client = useMemo(() => (validLink ? new GuestPartyClient(server, code, getGuestIdentity(server, code)?.guest_id ?? null) : null), [validLink, server, code])
  const [identity, setIdentity] = useState<GuestIdentity | null>(() => (validLink ? getGuestIdentity(server, code) : null))
  const [party, setParty] = useState<Party | null>(null)
  const [status, setStatus] = useState<GuestStatus>('loading')
  const [netError, setNetError] = useState<string | null>(null)
  const [rateLimited, setRateLimited] = useState(false)
  const timer = useRef(0)
  const rateLimitedRef = useRef(rateLimited)
  rateLimitedRef.current = rateLimited
  const ended = status === 'ended'

  useDocumentTitle(party?.name ? t('guest.documentTitle', { name: party.name }) : t('guest.title'))

  const load = useCallback(async () => {
    if (!client) return
    try {
      const p = await client.get()
      setParty(p)
      setStatus('ready')
      setNetError(null)
      setRateLimited(false)
    } catch (e) {
      const st = httpStatus(e)
      if (st === 404) {
        setStatus('ended')
        return
      }
      if (st === 429) setRateLimited(true)
      else setNetError(getErrorMessage(e, t('errors.load')))
      setStatus((s) => (s === 'loading' ? 'error' : s))
    }
  }, [client, t])

  // Sondeo cada ~3 s; se pausa con la pestaña oculta y se reanuda al volver
  useEffect(() => {
    if (!client || ended) return
    let stopped = false
    const schedule = (ms: number) => {
      window.clearTimeout(timer.current)
      if (!stopped && !document.hidden) timer.current = window.setTimeout(tick, ms)
    }
    const tick = async () => {
      await load()
      schedule(rateLimitedRef.current ? GUEST_BACKOFF_MS : GUEST_POLL_MS)
    }
    const onVisibility = () => {
      if (document.hidden) window.clearTimeout(timer.current)
      else tick()
    }
    tick()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client, load, ended])

  const onJoined = (id: GuestIdentity) => {
    setGuestIdentity(server, code, id)
    setLastGuestName(id.name)
    client?.setGuestId(id.guest_id)
    setIdentity(id)
    load()
  }
  const leave = () => {
    setGuestIdentity(server, code, null)
    client?.setGuestId(null)
    setIdentity(null)
  }

  return (
    <div className="min-h-dvh">
      <div className="ambient-bg" aria-hidden />
      <main id="main" className="mx-auto w-full max-w-2xl px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-5">
        <header className="flex items-center gap-3">
          <span className="grid place-items-center size-10 rounded-xl text-white shadow-glow shrink-0" style={{ background: 'var(--brand-gradient)' }} aria-hidden>
            <PartyPopper className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t('guest.eyebrow')}</p>
            <h1 id="main-heading" tabIndex={-1} className="text-2xl sm:text-3xl font-extrabold truncate outline-none">{party?.name || t('guest.title')}</h1>
          </div>
          {party && <span className="chip shrink-0" title={t('host.guests', { count: party.guests_count })}><Users className="size-4" aria-hidden /> <span className="tabular-nums">{formatNumber(party.guests_count)}</span><span className="sr-only">{t('host.guests', { count: party.guests_count })}</span></span>}
        </header>

        {!validLink ? (
          <EmptyState icon={<TriangleAlert />} title={t('guest.invalidTitle')}>{t('guest.invalidBody')}</EmptyState>
        ) : status === 'ended' ? (
          <EmptyState icon={<PartyPopper />} title={t('guest.endedTitle')}>{t('guest.endedBody')}</EmptyState>
        ) : (
          <>
            {isMixedContent(server) && <ErrorBox>{t('guest.mixedContent')}</ErrorBox>}
            {rateLimited && <p role="status" className="rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm">{t('guest.rateLimited')}</p>}
            {netError && status !== 'error' && (
              <p role="status" className="flex items-center gap-2 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm"><WifiOff className="size-4 shrink-0" aria-hidden /> {t('guest.reconnecting')}</p>
            )}
            {status === 'loading' && <div className="grid place-items-center py-16"><Spinner className="size-7" /></div>}
            {status === 'error' && <ErrorBox onRetry={load}>{netError || t('errors.load')} {t('guest.unreachable')}</ErrorBox>}
            {status === 'ready' && party && client && (
              identity ? (
                <GuestParty party={party} client={client} identity={identity} onChanged={load} onLeave={leave} onUpdate={setParty} />
              ) : (
                <>
                  <NowPlayingCard item={party.now_playing} label={t('nowPlaying.title')} />
                  <JoinForm client={client} onJoined={onJoined} />
                </>
              )
            )}
          </>
        )}
        <p className="text-center text-[11px] text-subtle">{t('guest.footer')}</p>
      </main>
    </div>
  )
}

function JoinForm({ client, onJoined }: { client: GuestPartyClient; onJoined: (id: GuestIdentity) => void }) {
  const { t } = useTranslation('party')
  const [name, setName] = useState(getLastGuestName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    setError(null)
    try {
      const guestId = await client.join(n)
      onJoined({ guest_id: guestId, name: n })
    } catch (err) {
      setError(guestError(err, t('errors.join'), t('guest.rateLimited')))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} aria-labelledby="party-join-h" className="card p-5 space-y-4">
      <div>
        <h2 id="party-join-h" className="text-lg font-bold">{t('join.title')}</h2>
        <p className="text-sm text-muted mt-0.5">{t('join.description')}</p>
      </div>
      <div>
        <label htmlFor="guest-name" className="label">{t('join.name')} <span className="text-danger" aria-hidden>*</span></label>
        <input id="guest-name" name="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="nickname" enterKeyHint="go" aria-invalid={error ? true : undefined} aria-describedby={error ? 'guest-name-err' : undefined} autoFocus />
        {error && <p id="guest-name-err" role="alert" className="hint text-danger">{error}</p>}
      </div>
      <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={busy}>{busy && <Spinner className="size-4 !text-current" />} {t('join.submit')}</button>
    </form>
  )
}

function GuestParty({ party, client, identity, onChanged, onLeave, onUpdate }: {
  party: Party
  client: GuestPartyClient
  identity: GuestIdentity
  onChanged: () => void
  onLeave: () => void
  onUpdate: (p: Party) => void
}) {
  const { t } = useTranslation('party')
  const queue = useMemo(() => sortPartyQueue(party.queue), [party.queue])
  const inParty = useMemo(() => new Set([...party.queue.map((i) => i.videoId), party.now_playing?.videoId].filter(Boolean) as string[]), [party])
  const mine = party.queue.filter((i) => i.added_by === identity.name).length

  const vote = async (item: PartyItem, value: 1 | -1) => {
    const prev = item.my_vote ?? 0
    const next = prev === value ? 0 : value
    // Actualización optimista
    onUpdate({ ...party, queue: party.queue.map((i) => (i.id === item.id ? { ...i, my_vote: next, votes: i.votes - prev + next } : i)) })
    try {
      await client.vote(item.id, next)
    } catch (e) {
      toast(guestError(e, t('errors.vote'), t('guest.rateLimited')), 'error')
    }
    onChanged()
  }

  return (
    <>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
        {t('guest.hello', { name: identity.name })}
        {party.max_per_guest ? <span className="badge bg-surface2 text-muted">{t('guest.myCount', { count: mine, max: party.max_per_guest })}</span> : null}
        <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={onLeave}>{t('guest.changeName')}</button>
      </p>
      <NowPlayingCard item={party.now_playing} label={t('nowPlaying.title')} />
      {party.allow_guests_search !== false && <GuestSearch client={client} inParty={inParty} onProposed={onChanged} seed={party.now_playing?.videoId ?? queue[0]?.videoId ?? null} />}
      <section aria-labelledby="guest-queue" className="card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 id="guest-queue" className="text-lg font-bold">{t('queue.title')}</h2>
          <span className="text-xs text-muted">{t('queue.count', { count: queue.length })}</span>
        </div>
        {queue.length === 0 ? (
          <p className="text-sm text-muted py-6 text-center">{t('queue.emptyGuest')}</p>
        ) : (
          <ol className="space-y-0.5" aria-label={t('queue.title')}>
            {queue.map((item, i) => (
              <QueueRow key={item.id} item={item} position={i + 1}>
                <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label={t('queue.voteGroup', { title: item.title })}>
                  <button type="button" className={`icon-btn icon-btn-sm ${item.my_vote === 1 ? 'text-success' : ''}`} aria-pressed={item.my_vote === 1} onClick={() => vote(item, 1)} aria-label={t('queue.voteUp')} title={t('queue.voteUp')}>
                    <ThumbsUp className={`size-4 ${item.my_vote === 1 ? 'fill-current' : ''}`} aria-hidden />
                  </button>
                  <VotesBadge votes={item.votes} />
                  <button type="button" className={`icon-btn icon-btn-sm ${item.my_vote === -1 ? 'text-danger' : ''}`} aria-pressed={item.my_vote === -1} onClick={() => vote(item, -1)} aria-label={t('queue.voteDown')} title={t('queue.voteDown')}>
                    <ThumbsDown className={`size-4 ${item.my_vote === -1 ? 'fill-current' : ''}`} aria-hidden />
                  </button>
                </div>
              </QueueRow>
            ))}
          </ol>
        )}
      </section>
    </>
  )
}

function GuestSearch({ client, inParty, onProposed, seed }: { client: GuestPartyClient; inParty: Set<string>; onProposed: () => void; seed: string | null }) {
  const { t } = useTranslation('party')
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Song[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [disabled, setDisabled] = useState(false)
  const [proposing, setProposing] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  // La muestra no sigue sonando al salir de la fiesta
  useEffect(() => () => stopPreview(), [])

  const search = async (e: FormEvent) => {
    e.preventDefault()
    const query = q.trim()
    if (!query) return
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    setLoading(true)
    setError(null)
    try {
      setResults(await client.search(query, ac.signal))
    } catch (err) {
      if (ac.signal.aborted) return
      const st = httpStatus(err)
      if (st === 403) setDisabled(true)
      else setError(guestError(err, t('errors.search'), t('guest.rateLimited')))
    } finally {
      if (!ac.signal.aborted) setLoading(false)
    }
  }

  const propose = async (song: Song) => {
    setProposing(song.videoId)
    stopPreview()
    try {
      await client.propose(song)
      toast(t('search.proposed', { title: song.title }), 'success')
      onProposed()
    } catch (err) {
      toast(guestError(err, t('errors.propose'), t('guest.rateLimited')), 'error')
    } finally {
      setProposing(null)
    }
  }

  if (disabled) return <p className="card p-4 text-sm text-muted">{t('search.disabled')}</p>

  return (
    <section aria-labelledby="guest-search-h" className="card p-4 sm:p-5">
      <h2 id="guest-search-h" className="text-lg font-bold mb-3">{t('search.title')}</h2>
      <form role="search" onSubmit={search} className="flex gap-2">
        <label htmlFor="guest-q" className="sr-only">{t('search.label')}</label>
        <input id="guest-q" name="q" type="search" className="input flex-1" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim()) { abort.current?.abort(); setResults(null); setLoading(false) } }} placeholder={t('search.placeholder')} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        <button type="submit" className="btn btn-primary shrink-0" disabled={loading} aria-label={t('search.submit')}>{loading ? <Spinner className="size-4 !text-current" /> : <Search className="size-4" aria-hidden />}<span className="hidden sm:inline">{t('search.submit')}</span></button>
      </form>
      <div aria-live="polite" className="sr-only">{results ? t('search.resultsCount', { count: results.length }) : ''}</div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {!results && !loading && <GuestSuggestions client={client} seed={seed} inParty={inParty} proposing={proposing} onPropose={propose} />}
      {results && (
        results.length === 0 ? <p className="mt-4 text-sm text-muted text-center">{t('search.noResults')}</p> : (
          <ul className="mt-3 space-y-0.5">
            {results.slice(0, 20).map((song) => (
              <GuestSongRow key={song.videoId} song={song} client={client} already={inParty.has(song.videoId)} proposing={proposing === song.videoId} onPropose={propose} />
            ))}
          </ul>
        )
      )}
    </section>
  )
}

function GuestSongRow({ song, client, already, proposing, onPropose }: {
  song: Song
  client: GuestPartyClient
  already: boolean
  proposing: boolean
  onPropose: (song: Song) => void
}) {
  const { t } = useTranslation('party')
  // Mantener pulsada la fila: suena la muestra mientras se mantiene
  const hold = useHold<HTMLLIElement>(() => startPreview({ videoId: song.videoId, title: song.title, artist: song.artist }, client.previewUrl(song)), releasePreview)
  return (
    <li {...hold} className="flex items-center gap-2 rounded-2xl p-2 hover:bg-surface2/60">
      <Cover src={song.thumbnail} size={48} rounded="rounded-lg" className="size-12 shrink-0" icon={<Music2 className="size-5" />} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{song.title}</p>
        <p className="truncate text-xs text-muted">{song.artist}<SongDuration song={song} prefix=" · " /></p>
      </div>
      <PreviewButton song={{ videoId: song.videoId, title: song.title, artist: song.artist }} src={() => client.previewUrl(song)} />
      <button type="button" className="btn btn-secondary btn-sm shrink-0" disabled={already || proposing} onClick={() => onPropose(song)} aria-label={already ? t('search.alreadyIn', { title: song.title }) : t('search.proposeTitle', { title: song.title })}>
        {proposing ? <Spinner className="size-4" /> : <Plus className="size-4" aria-hidden />} {already ? t('search.inQueue') : t('search.propose')}
      </button>
    </li>
  )
}

type SuggestionTab = 'forParty' | 'top' | 'trending'
const suggestionsCache = new WeakMap<GuestPartyClient, { seed: string | null; data: PartySuggestions }>()

/** País del navegador (es-ES → ES) para «lo más escuchado»; sin región, global. */
function browserCountry(): string {
  const m = /-([A-Za-z]{2})\b/.exec(navigator.language || '')
  return m ? m[1].toUpperCase() : 'ZZ'
}

function GuestSuggestions({ client, seed, inParty, proposing, onPropose }: {
  client: GuestPartyClient
  seed: string | null
  inParty: Set<string>
  proposing: string | null
  onPropose: (song: Song) => void
}) {
  const { t } = useTranslation('party')
  const cached = suggestionsCache.get(client)
  const [data, setData] = useState<PartySuggestions | null>(cached?.data ?? null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<SuggestionTab | null>(null)

  // Se piden otra vez al cambiar lo que suena (las parecidas dependen de ello; el servidor las guarda).
  // Al vaciar el buscador se vuelve a montar: con la misma semilla se usa lo ya recibido.
  useEffect(() => {
    if (suggestionsCache.get(client)?.seed === seed) return
    const ac = new AbortController()
    client.suggestions(browserCountry(), ac.signal)
      .then((d) => { suggestionsCache.set(client, { seed, data: d }); setData(d); setFailed(false) })
      .catch(() => { if (!ac.signal.aborted) setFailed(true) })
    return () => ac.abort()
  }, [client, seed])

  if (failed && !data) return null // servidor anterior a 1.4.19 o sin conexión: solo el buscador
  if (!data) return <div className="grid place-items-center py-6"><Spinner /></div>

  const tabs = (['forParty', 'top', 'trending'] as const).filter((k) => data[k].length > 0)
  if (!tabs.length) return null
  const current = tab && tabs.includes(tab) ? tab : tabs[0]
  const songs = data[current].filter((s) => current !== 'forParty' || !inParty.has(s.videoId))

  return (
    <div className="mt-4">
      <p className="text-xs text-muted mb-2">{t('suggest.hint')}</p>
      <div role="tablist" aria-label={t('suggest.title')} className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={current === k} className="chip shrink-0" onClick={() => setTab(k)}>
            {t(`suggest.${k}`)}
          </button>
        ))}
      </div>
      <ul role="tabpanel" className="mt-2 space-y-0.5">
        {songs.map((song) => (
          <GuestSongRow key={song.videoId} song={song} client={client} already={inParty.has(song.videoId)} proposing={proposing === song.videoId} onPropose={onPropose} />
        ))}
      </ul>
    </div>
  )
}
