import { FormEvent, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MonitorSpeaker } from 'lucide-react'
import { timeAgo } from '../../services/api'
import { toast } from '../../ui/toast'
import { useConnect } from './ConnectProvider'
import { DeviceKindIcon } from './DevicePicker'

function connectedSince(v: string | number): string {
  // Acepta ISO, ms o segundos epoch (time.time() de Python)
  const n = typeof v === 'number' ? v : Number(v)
  if (isFinite(n) && n > 0) return timeAgo(new Date(n < 1e12 ? n * 1000 : n).toISOString())
  return timeAgo(String(v))
}

/** Ajustes → Connect: nombre del dispositivo y dispositivos conectados. */
export function ConnectSettings() {
  const { t } = useTranslation('connect')
  const c = useConnect()
  const [name, setName] = useState(c.deviceName)
  useEffect(() => setName(c.deviceName), [c.deviceName])
  if (!c.enabled) return null

  const save = (e: FormEvent) => {
    e.preventDefault()
    c.setDeviceName(name === c.defaultName ? '' : name)
    toast(t('settings.saved'), 'success')
  }

  const statusTone = c.status === 'open' ? 'bg-success' : c.status === 'offline' ? 'bg-danger' : 'bg-warning'

  return (
    <section id="settings-connect" aria-labelledby="h-connect" className="card p-5 sm:p-6 scroll-mt-24">
      <div className="flex items-start gap-3 mb-4">
        <span className="grid place-items-center size-10 rounded-xl bg-accent/12 text-accent shrink-0" aria-hidden><MonitorSpeaker className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="h-connect" className="text-lg font-bold">{t('settings.title')}</h2>
          <p className="text-sm text-muted mt-0.5">{t('settings.description')}</p>
        </div>
        <p className="flex items-center gap-2 text-xs font-semibold text-muted shrink-0" role="status" aria-live="polite">
          <span className={`size-2 rounded-full ${statusTone}`} aria-hidden />
          {t(`status.${c.status === 'idle' ? 'connecting' : c.status}`)}
        </p>
      </div>
      <form onSubmit={save} className="space-y-2">
        <label htmlFor="connect-name" className="label">{t('settings.nameLabel')}</label>
        <div className="flex gap-2">
          <input id="connect-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={c.defaultName} autoComplete="off" />
          <button type="submit" className="btn btn-primary">{t('settings.save')}</button>
        </div>
        <p className="hint">{t('settings.nameHint')}</p>
      </form>
      <h3 className="label mt-5">{t('settings.devices', { count: c.devices.length })}</h3>
      {c.devices.length === 0 ? (
        <p className="text-sm text-muted">{t('settings.noDevices')}</p>
      ) : (
        <ul className="divide-y divide-line/50">
          {c.devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2.5">
              <span className="grid place-items-center size-9 rounded-xl bg-surface2 text-muted shrink-0"><DeviceKindIcon kind={d.kind} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {d.name}
                  {d.id === c.selfId && <span className="ml-2 badge bg-accent/15 text-accent">{t('settings.thisDevice')}</span>}
                </p>
                <p className="text-xs text-muted truncate">
                  {t(`kind.${d.kind}`)} · {t('settings.connectedSince', { when: connectedSince(d.connected_at) })}
                  {d.state?.track ? ` · ${d.state.track.title}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
