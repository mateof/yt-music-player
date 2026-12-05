import { FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Copy, Gauge, Link2, Share2, Trash2, UserPlus } from 'lucide-react'
import {
  AppUser, Invite, LimitUsage, RegistrationMode, UserLimits, createInvite, deleteInvite, formatBytes, getBackendUrl, getErrorMessage, getInvites,
  revokeInvite, saveLimitDefaults, saveUserLimits, setRegistrationMode, timeAgo,
} from '../../services/api'
import { Dialog, ErrorBox, SkeletonRows, Spinner, copyText } from '../../ui/primitives'
import { QrCode } from '../../ui/QrCode'
import { toast } from '../../ui/toast'
import { useAsync } from '../../ui/useAsync'
import { formatDate } from '../../i18n/format'
import { inviteUrl } from './invites'

const LIMIT_KEYS: (keyof UserLimits)[] = ['active_jobs', 'tracks_day', 'gb_month']

// ---------- registro ----------

/** Quién puede crear cuenta: solo con invitación (por defecto) o cualquiera. */
export function RegistrationSettings({ mode, onChange }: { mode: RegistrationMode; onChange: () => void }) {
  const { t } = useTranslation('admin')
  const [busy, setBusy] = useState(false)
  const change = async (next: RegistrationMode) => {
    if (next === mode) return
    setBusy(true)
    try {
      await setRegistrationMode(next)
      onChange()
      toast(t(`registration.saved.${next}`), 'success')
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset className="space-y-2" disabled={busy}>
      <legend className="font-semibold mb-1">{t('registration.title')}</legend>
      {(['invite', 'open'] as RegistrationMode[]).map((m) => (
        <label key={m} className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${mode === m ? 'border-accent bg-accent/5' : 'border-line/60'}`}>
          <input type="radio" name="registration" className="mt-1 accent-[var(--c-accent)]" checked={mode === m} onChange={() => change(m)} />
          <span>
            <span className="block text-sm font-medium">{t(`registration.${m}`)}</span>
            <span className="block text-xs text-muted">{t(`registration.${m}Hint`)}</span>
          </span>
        </label>
      ))}
      {mode === 'open' && <OpenLink />}
    </fieldset>
  )
}

function OpenLink() {
  const { t } = useTranslation('admin')
  const url = inviteUrl(getBackendUrl())
  return (
    <div className="flex gap-2">
      <label htmlFor="open-link" className="sr-only">{t('registration.openLink')}</label>
      <input id="open-link" readOnly value={url} className="input text-xs" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn btn-secondary shrink-0" onClick={async () => toast((await copyText(url)) ? t('invites.copied') : t('users.copyFailed'), 'info')}>
        <Copy className="size-4" aria-hidden /> {t('users.copy')}
      </button>
    </div>
  )
}

// ---------- invitaciones ----------

export function InvitesSection() {
  const { t } = useTranslation('admin')
  const res = useAsync(getInvites, [])
  const [open, setOpen] = useState(false)
  const [created, setCreated] = useState<{ url: string; invite: Invite } | null>(null)

  return (
    <section aria-labelledby="h-invites" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="h-invites" className="text-lg font-bold">{t('invites.title')}</h2>
          <p className="text-sm text-muted">{t('invites.subtitle')}</p>
        </div>
        <button type="button" className="btn btn-primary shrink-0" onClick={() => setOpen(true)}><UserPlus className="size-4" aria-hidden /> {t('invites.new')}</button>
      </div>
      {res.error && <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>}
      {res.loading ? <SkeletonRows count={2} /> : (res.data?.invites.length ?? 0) === 0 ? (
        <p className="text-sm text-muted">{t('invites.none')}</p>
      ) : (
        <ul className="divide-y divide-line/50 card">
          {res.data!.invites.map((inv) => <InviteRow key={inv.id} invite={inv} onChange={res.reload} />)}
        </ul>
      )}
      <NewInviteDialog open={open} onClose={() => setOpen(false)} onCreated={(c) => { setOpen(false); setCreated(c); res.reload() }} />
      <Dialog open={!!created} onClose={() => setCreated(null)} title={t('invites.ready')}>
        {created && <InviteReveal url={created.url} invite={created.invite} />}
      </Dialog>
    </section>
  )
}

function InviteRow({ invite, onChange }: { invite: Invite; onChange: () => void }) {
  const { t } = useTranslation('admin')
  const run = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn()
      onChange()
      toast(ok, 'success')
    } catch (e) {
      toast(getErrorMessage(e), 'error')
    }
  }
  const usedUp = !!invite.maxUses && invite.uses >= invite.maxUses
  const state = invite.revoked ? t('invites.revoked') : invite.valid ? t('invites.validUntil', { date: formatDate(invite.expiresAt) }) : usedUp ? t('invites.usedUp') : t('invites.expired')
  return (
    <li className="flex flex-wrap items-center gap-3 p-4">
      <Link2 className={`size-5 shrink-0 ${invite.valid ? 'text-accent' : 'text-muted'}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold truncate">{invite.note || t('invites.noNote')}</p>
        <p className="text-xs text-muted">
          {state} · {invite.maxUses ? t('invites.usesOf', { uses: invite.uses, max: invite.maxUses }) : t('invites.usesUnlimited', { uses: invite.uses })}
          {invite.users.length > 0 && <> · {t('invites.usedBy', { names: invite.users.join(', ') })}</>}
        </p>
      </div>
      {invite.valid && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => run(() => revokeInvite(invite.id), t('invites.revokedToast'))}>
          <Ban className="size-3.5" aria-hidden /> {t('invites.revoke')}
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => run(() => deleteInvite(invite.id), t('invites.deletedToast'))} aria-label={t('invites.deleteLabel', { note: invite.note || t('invites.noNote') })}>
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </li>
  )
}

function NewInviteDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: { url: string; invite: Invite }) => void }) {
  const { t } = useTranslation('admin')
  const [note, setNote] = useState('')
  const [days, setDays] = useState(7)
  const [uses, setUses] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await createInvite({ note: note.trim(), days, max_uses: uses })
      setNote('')
      onCreated({ url: inviteUrl(getBackendUrl(), r.code), invite: r.invite })
    } catch (err) {
      setError(getErrorMessage(err, t('invites.createFailed')))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title={t('invites.new')}>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="inv-note" className="label">{t('invites.note')}</label>
          <input id="inv-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={t('invites.notePlaceholder')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="inv-days" className="label">{t('invites.expires')}</label>
            <select id="inv-days" className="input" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[1, 7, 30, 365].map((d) => <option key={d} value={d}>{t('invites.days', { count: d })}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="inv-uses" className="label">{t('invites.uses')}</label>
            <select id="inv-uses" className="input" value={uses} onChange={(e) => setUses(Number(e.target.value))}>
              {[1, 5, 20, 0].map((u) => <option key={u} value={u}>{u ? t('invites.people', { count: u }) : t('invites.unlimited')}</option>)}
            </select>
          </div>
        </div>
        <p className="hint">{t('invites.newHint')}</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('create')}</button>
        </div>
      </form>
    </Dialog>
  )
}

function InviteReveal({ url, invite }: { url: string; invite: Invite }) {
  const { t } = useTranslation('admin')
  const canShare = typeof navigator.share === 'function'
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('invites.copyNow')} <strong className="text-fg">{t('users.notShownAgain')}</strong>.</p>
      <div className="grid place-items-center"><QrCode url={url} alt={t('invites.qrAlt')} loadingLabel={t('invites.qrLoading')} /></div>
      <div className="flex gap-2">
        <label htmlFor="inv-url" className="sr-only">{t('invites.link')}</label>
        <input id="inv-url" readOnly value={url} className="input text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn-primary shrink-0" onClick={async () => toast((await copyText(url)) ? t('invites.copied') : t('users.copyFailed'), 'info')}>
          <Copy className="size-4" aria-hidden /> {t('users.copy')}
        </button>
      </div>
      {canShare && (
        <button type="button" className="btn btn-secondary w-full" onClick={() => navigator.share({ title: t('invites.shareTitle'), url }).catch(() => undefined)}>
          <Share2 className="size-4" aria-hidden /> {t('invites.share')}
        </button>
      )}
      <p className="hint">
        {t('invites.validUntil', { date: formatDate(invite.expiresAt) })} · {invite.maxUses ? t('invites.people', { count: invite.maxUses }) : t('invites.unlimited')}
      </p>
    </div>
  )
}

// ---------- límites ----------

function LimitFields({ values, placeholders, onChange, idPrefix }: {
  values: Partial<Record<keyof UserLimits, string>>
  placeholders?: UserLimits
  onChange: (k: keyof UserLimits, v: string) => void
  idPrefix: string
}) {
  const { t } = useTranslation('admin')
  return (
    <div className="grid sm:grid-cols-3 gap-3">
      {LIMIT_KEYS.map((k) => (
        <div key={k}>
          <label htmlFor={`${idPrefix}-${k}`} className="label">{t(`limits.${k}`)}</label>
          <input id={`${idPrefix}-${k}`} className="input" type="number" min={0} inputMode="numeric" value={values[k] ?? ''}
            placeholder={placeholders ? String(placeholders[k]) : undefined} onChange={(e) => onChange(k, e.target.value)} />
        </div>
      ))}
    </div>
  )
}

/** Límites por defecto de los usuarios que no son administradores. */
export function LimitDefaults({ defaults, onSaved }: { defaults: UserLimits; onSaved: () => void }) {
  const { t } = useTranslation('admin')
  const [values, setValues] = useState<Partial<Record<keyof UserLimits, string>>>(() => Object.fromEntries(LIMIT_KEYS.map((k) => [k, String(defaults[k])])))
  const [busy, setBusy] = useState(false)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await saveLimitDefaults(Object.fromEntries(LIMIT_KEYS.map((k) => [k, Number(values[k] || 0)])))
      onSaved()
      toast(t('limits.saved'), 'success')
    } catch (err) {
      toast(getErrorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <h3 className="font-semibold">{t('limits.title')}</h3>
        <p className="text-xs text-muted">{t('limits.hint')}</p>
      </div>
      <LimitFields values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} idPrefix="lim-def" />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>{busy && <Spinner className="size-3.5" />} {t('limits.save')}</button>
    </form>
  )
}

/** «Hoy 12/300 canciones · Este mes 1,2 GB/20 GB» */
export function UsageLine({ usage, limits }: { usage?: LimitUsage; limits?: UserLimits | null }) {
  const { t } = useTranslation('admin')
  if (!usage) return null
  const day = limits?.tracks_day ? `${usage.tracks_day}/${limits.tracks_day}` : String(usage.tracks_day)
  const month = limits?.gb_month ? `${formatBytes(usage.bytes_month)}/${limits.gb_month} GB` : formatBytes(usage.bytes_month)
  return <>{t('limits.usage', { day, month })}</>
}

export function UserLimitsButton({ user, defaults, onSaved }: { user: AppUser; defaults: UserLimits; onSaved: () => void }) {
  const { t } = useTranslation('admin')
  const [open, setOpen] = useState(false)
  const overrides = user.limit_overrides ?? {}
  const [values, setValues] = useState<Partial<Record<keyof UserLimits, string>>>({})
  const [busy, setBusy] = useState(false)
  const start = () => {
    setValues(Object.fromEntries(LIMIT_KEYS.map((k) => [k, overrides[k] !== undefined ? String(overrides[k]) : ''])))
    setOpen(true)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      // Vacío = el valor por defecto
      await saveUserLimits(user.id, Object.fromEntries(LIMIT_KEYS.map((k) => [k, values[k] === '' || values[k] === undefined ? null : Number(values[k])])))
      setOpen(false)
      onSaved()
      toast(t('limits.saved'), 'success')
    } catch (err) {
      toast(getErrorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={start}><Gauge className="size-3.5" aria-hidden /> {t('limits.button')}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('limits.userTitle', { name: user.name })}>
        <form onSubmit={save} className="space-y-3">
          <p className="text-sm text-muted">{t('limits.userHint')}</p>
          <LimitFields values={values} placeholders={defaults} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} idPrefix={`lim-${user.id}`} />
          <p className="text-xs text-muted"><UsageLine usage={user.usage} limits={user.limits} /> · {t('limits.since', { when: timeAgo(user.created_at) })}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>{t('cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy && <Spinner className="size-4 !text-on-accent" />} {t('limits.save')}</button>
          </div>
        </form>
      </Dialog>
    </>
  )
}
