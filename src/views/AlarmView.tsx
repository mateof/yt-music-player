import { FormEvent, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TFunction } from 'i18next'
import { AlarmClock, Bell, BellRing, Pencil, Plus, Sun, Trash2, TriangleAlert, Volume2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getLocalPlaylists } from '../services/api'
import { useLibraryPlaylists } from '../features/playlists/libraryPlaylists'
import { getMixes } from '../services/stats'
import { useAsync } from '../ui/useAsync'
import { Dialog, EmptyState, PageTitle, Slider, Spinner, Switch } from '../ui/primitives'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { toast } from '../ui/toast'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { formatClock, formatDuration, formatList, formatPercent, weekdayName } from '../i18n/format'
import {
  Alarm, AlarmSource, deleteAlarm, fireAlarmNow, newAlarmId, nextOccurrence, saveAlarm, setAlarmPrefs, updateAlarm, useAlarms,
} from '../features/alarm/alarms'
import { mixText } from '../features/stats/MixesShelf'

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

function sameDays(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((d) => b.includes(d))
}

function useNow(everyMs: number): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(id)
  }, [everyMs])
  return now
}

function sourceKey(s: AlarmSource): string {
  return s.type === 'liked' ? 'liked' : s.type === 'local' ? `local:${s.name}` : `${s.type}:${s.id}`
}

export function AlarmView() {
  const { t } = useTranslation('alarm')
  const { alarms, prefs } = useAlarms()
  const [editing, setEditing] = useState<Alarm | null>(null)
  const [toDelete, setToDelete] = useState<Alarm | null>(null)
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  const now = useNow(30_000)
  useDocumentTitle(t('title'))

  const wakeLockSupported = 'wakeLock' in navigator
  const sorted = [...alarms].sort((a, b) => a.time.localeCompare(b.time))

  const daysText = (days: number[]): string => {
    if (days.length === 0) return t('days.once')
    if (days.length === 7) return t('days.everyDay')
    if (sameDays(days, [0, 1, 2, 3, 4])) return t('days.weekdays')
    if (sameDays(days, [5, 6])) return t('days.weekend')
    return formatList([...days].sort().map((d) => weekdayName(d, 'short')))
  }

  const requestNotifications = async () => {
    if (!('Notification' in window)) return
    try {
      setPermission(await Notification.requestPermission())
    } catch {
      // navegadores antiguos con callback
    }
  }

  const blank = (): Alarm => ({
    id: newAlarmId(),
    enabled: true,
    time: '07:30',
    days: [0, 1, 2, 3, 4],
    label: '',
    source: { type: 'liked' },
    volume: 0.7,
    fadeSeconds: 60,
    shuffle: true,
  })

  return (
    <div className="max-w-3xl">
      <PageTitle
        subtitle={t('subtitle')}
        actions={<button type="button" className="btn btn-primary" onClick={() => setEditing(blank())}><Plus className="size-4" aria-hidden /> {t('new')}</button>}
      >
        {t('title')}
      </PageTitle>

      <div role="note" className="flex gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm mb-6">
        <TriangleAlert className="size-5 text-warning shrink-0 mt-0.5" aria-hidden />
        <div className="space-y-1">
          <p className="font-semibold">{t('limits.title')}</p>
          <p className="text-muted">{t('limits.body')}</p>
          <p className="text-muted">{t('limits.autoplay')}</p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState icon={<AlarmClock />} title={t('empty.title')} action={<button type="button" className="btn btn-primary" onClick={() => setEditing(blank())}><Plus className="size-4" aria-hidden /> {t('new')}</button>}>
          {t('empty.body')}
        </EmptyState>
      ) : (
        <ul className="space-y-3" aria-label={t('listLabel')}>
          {sorted.map((a) => {
            const [h, m] = a.time.split(':').map(Number)
            const next = nextOccurrence(a, new Date(now))
            const inSec = next ? Math.max(0, (next.getTime() - now) / 1000) : 0
            return (
              <li key={a.id} className={`card p-4 sm:p-5 flex flex-wrap items-center gap-4 ${a.enabled ? '' : 'opacity-70'}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-4xl font-extrabold tabular-nums">{formatClock(h, m)}</p>
                  <p className="text-sm text-muted truncate">
                    {a.label ? `${a.label} · ` : ''}{daysText(a.days)} · {sourceLabel(a.source, t)}
                  </p>
                  <p className="text-xs text-subtle mt-0.5">
                    {next ? (a.snoozeUntil && a.snoozeUntil > now ? t('snoozedIn', { time: formatDuration(inSec) }) : t('ringsIn', { time: formatDuration(inSec) })) : t('off')}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => fireAlarmNow(a.id)} aria-label={t('test', { time: formatClock(h, m) })} title={t('testShort')}><BellRing className="size-5" aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => setEditing(a)} aria-label={t('edit', { time: formatClock(h, m) })} title={t('editShort')}><Pencil className="size-4" aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-sm text-danger" onClick={() => setToDelete(a)} aria-label={t('delete', { time: formatClock(h, m) })} title={t('deleteShort')}><Trash2 className="size-4" aria-hidden /></button>
                  <div className="w-32">
                    <Switch
                      checked={a.enabled}
                      onChange={(v) => updateAlarm(a.id, { enabled: v, snoozeUntil: null, lastFired: Date.now() })}
                      label={<span className="sr-only">{t('enabled', { time: formatClock(h, m) })}</span>}
                    />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <section aria-labelledby="alarm-opts" className="card p-5 sm:p-6 mt-6">
        <h2 id="alarm-opts" className="text-lg font-bold mb-2">{t('options.title')}</h2>
        <div className="divide-y divide-line/50">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium inline-flex items-center gap-2"><Bell className="size-4 text-muted" aria-hidden /> {t('options.notifications')}</p>
              <p className="text-xs text-muted mt-0.5">
                {permission === 'granted' ? t('options.notificationsOn') : permission === 'denied' ? t('options.notificationsDenied') : permission === 'unsupported' ? t('options.notificationsUnsupported') : t('options.notificationsHint')}
              </p>
            </div>
            {permission === 'default' && <button type="button" className="btn btn-secondary btn-sm" onClick={requestNotifications}>{t('options.allow')}</button>}
          </div>
          <Switch
            checked={prefs.wakeLock && wakeLockSupported}
            disabled={!wakeLockSupported}
            onChange={(v) => setAlarmPrefs({ wakeLock: v })}
            label={<span className="inline-flex items-center gap-2"><Sun className="size-4 text-muted" aria-hidden /> {t('options.wakeLock')}</span>}
            description={wakeLockSupported ? t('options.wakeLockHint') : t('options.wakeLockUnsupported')}
          />
        </div>
      </section>

      {editing && <AlarmEditor alarm={editing} isNew={!alarms.some((a) => a.id === editing.id)} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={() => { if (toDelete) deleteAlarm(toDelete.id) }}
        title={t('confirmDelete.title')}
        confirmLabel={t('confirmDelete.confirm')}
        danger
      >
        {toDelete && t('confirmDelete.body', { time: formatClock(...(toDelete.time.split(':').map(Number) as [number, number])) })}
      </ConfirmDialog>
    </div>
  )
}

function sourceLabel(s: AlarmSource, t: TFunction<'alarm'>): string {
  if (s.type === 'liked') return t('source.liked')
  return s.name
}

function AlarmEditor({ alarm, isNew, onClose }: { alarm: Alarm; isNew: boolean; onClose: () => void }) {
  const { t } = useTranslation('alarm')
  const { t: tm } = useTranslation('mixes')
  const app = useApp()
  const [draft, setDraft] = useState<Alarm>(alarm)
  const [open, setOpen] = useState(true)
  const ids = { time: useId(), label: useId(), source: useId() }
  const authed = app.isAuthenticated
  const statsOn = app.hasFeature('stats')
  const playlists = useLibraryPlaylists(authed)
  const mixes = useAsync(getMixes, [app.backendUrl], { enabled: statsOn })
  const locals = useAsync(getLocalPlaylists, [app.backendUrl])
  const loadingSources = (authed && playlists.loading) || (statsOn && mixes.loading) || locals.loading

  const set = (changes: Partial<Alarm>) => setDraft((d) => ({ ...d, ...changes }))
  const toggleDay = (d: number) => set({ days: draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort() })

  const options: Array<{ group: string; items: Array<{ key: string; label: string; source: AlarmSource }> }> = [
    ...(authed ? [{ group: t('source.groupLibrary'), items: [
      { key: 'liked', label: t('source.liked'), source: { type: 'liked' } as AlarmSource },
      ...(playlists.data ?? []).map((p) => ({ key: `playlist:${p.playlistId}`, label: p.title, source: { type: 'playlist', id: p.playlistId, name: p.title } as AlarmSource })),
    ] }] : []),
    ...(statsOn && mixes.data?.length ? [{ group: t('source.groupMixes'), items: mixes.data.map((m) => {
      const name = mixText(m, tm).title
      return { key: `mix:${m.id}`, label: name, source: { type: 'mix', id: m.id, name } as AlarmSource }
    }) }] : []),
    ...(locals.data?.length ? [{ group: t('source.groupLocal'), items: locals.data.map((l) => ({ key: `local:${l.name}`, label: l.name, source: { type: 'local', name: l.name } as AlarmSource })) }] : []),
  ]
  const flat = options.flatMap((g) => g.items)
  const current = sourceKey(draft.source)
  const currentMissing = !flat.some((o) => o.key === current)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (currentMissing && !flat.length) {
      toast(t('editor.noSources'), 'error')
      return
    }
    // lastFired = ahora: no sonar de inmediato si la hora de hoy acaba de pasar
    saveAlarm({ ...draft, label: draft.label.trim(), enabled: true, snoozeUntil: null, lastFired: Date.now() })
    toast(isNew ? t('toast.created') : t('toast.saved'), 'success')
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isNew ? t('editor.newTitle') : t('editor.editTitle')}
      dismissible={false}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>{t('editor.cancel')}</button>
          <button type="submit" form="alarm-form" className="btn btn-primary">{t('editor.save')}</button>
        </>
      }
    >
      <form id="alarm-form" onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor={ids.time} className="label">{t('editor.time')}</label>
          <input id={ids.time} type="time" required className="input font-display text-2xl h-14 tabular-nums w-44" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
        </div>

        <fieldset>
          <legend className="label">{t('editor.days')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {ALL_DAYS.map((d) => (
              <button key={d} type="button" className="chip min-w-11 justify-center" aria-pressed={draft.days.includes(d)} aria-label={weekdayName(d, 'long')} onClick={() => toggleDay(d)}>
                {weekdayName(d, 'short')}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-2 text-xs">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ days: [0, 1, 2, 3, 4] })}>{t('days.weekdays')}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ days: [5, 6] })}>{t('days.weekend')}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ days: ALL_DAYS })}>{t('days.everyDay')}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ days: [] })}>{t('days.once')}</button>
          </div>
        </fieldset>

        <div>
          <label htmlFor={ids.source} className="label">{t('editor.source')}</label>
          <div className="flex items-center gap-2">
            <select
              id={ids.source}
              className="input"
              value={current}
              onChange={(e) => {
                const o = flat.find((x) => x.key === e.target.value)
                if (o) set({ source: o.source })
              }}
            >
              {currentMissing && <option value={current}>{sourceLabel(draft.source, t)}</option>}
              {options.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.items.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </optgroup>
              ))}
            </select>
            {loadingSources && <Spinner className="size-5 shrink-0" label={t('editor.loadingSources')} />}
          </div>
          {!authed && <p className="hint">{t('editor.loginHint')}</p>}
        </div>

        <Switch checked={draft.shuffle} onChange={(v) => set({ shuffle: v })} label={t('editor.shuffle')} />

        <div>
          <p className="label inline-flex items-center gap-2"><Volume2 className="size-4 text-muted" aria-hidden /> {t('editor.volume', { value: formatPercent(draft.volume) })}</p>
          <Slider min={5} max={100} step={5} value={Math.round(draft.volume * 100)} onChange={(v) => set({ volume: v / 100 })} label={t('editor.volumeLabel')} valueText={formatPercent(draft.volume)} className="w-full" />
        </div>

        <div>
          <p className="label">{t('editor.fade', { value: draft.fadeSeconds ? formatDuration(draft.fadeSeconds, 'short', true) : t('editor.fadeOff') })}</p>
          <Slider min={0} max={300} step={15} value={draft.fadeSeconds} onChange={(v) => set({ fadeSeconds: v })} label={t('editor.fadeLabel')} valueText={draft.fadeSeconds ? formatDuration(draft.fadeSeconds, 'long', true) : t('editor.fadeOff')} className="w-full" />
        </div>

        <div>
          <label htmlFor={ids.label} className="label">{t('editor.label')}</label>
          <input id={ids.label} className="input" maxLength={60} value={draft.label} onChange={(e) => set({ label: e.target.value })} placeholder={t('editor.labelPlaceholder')} />
        </div>
      </form>
    </Dialog>
  )
}
