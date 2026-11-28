import { AppWindow, Check, Laptop, MonitorSpeaker, Smartphone, Unplug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ConnectDevice, DeviceKind } from '../../services/connect'
import { usePlayer } from '../../player/PlayerContext'
import { Menu, MenuSeparator } from '../../ui/primitives'
import { useConnect } from './ConnectProvider'

export function DeviceKindIcon({ kind, className = 'size-4' }: { kind: DeviceKind | 'self'; className?: string }) {
  const Icon = kind === 'android' ? Smartphone : kind === 'pwa' ? AppWindow : Laptop
  return <Icon className={className} aria-hidden />
}

function DeviceRow({ device, active, onPick }: { device: ConnectDevice; active: boolean; onPick: () => void }) {
  const { t } = useTranslation('connect')
  const st = device.state
  const sub = st?.track ? `${st.paused ? t('picker.paused') : t('picker.playing')} · ${st.track.title}` : t('picker.idle')
  return (
    <button type="button" role="menuitemradio" aria-checked={active} className="menu-item items-start" onClick={onPick}>
      <span className={`mt-0.5 ${active ? 'text-accent' : 'text-muted'}`}><DeviceKindIcon kind={device.kind} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${active ? 'text-accent font-semibold' : ''}`}>{device.name}</span>
        <span className="block truncate text-xs text-muted">{sub}</span>
      </span>
      {active && <Check className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />}
    </button>
  )
}

/**
 * Selector "Reproduciendo en…": elegir otro dispositivo transfiere la reproducción (si aquí suena algo)
 * o pasa a controlarlo a distancia.
 */
export function DevicePicker({ className = 'icon-btn icon-btn-sm' }: { className?: string }) {
  const { t } = useTranslation('connect')
  const c = useConnect()
  const p = usePlayer()
  if (!c.enabled) return null
  const remoteActive = !!c.remote
  const label = remoteActive ? t('picker.labelRemote', { name: c.remote?.name }) : t('picker.label')
  const offline = c.status !== 'open'

  return (
    <Menu
      label={label}
      triggerClassName={`${className} relative ${remoteActive ? 'text-accent' : ''}`}
      trigger={
        <>
          <MonitorSpeaker className="size-5" aria-hidden />
          {c.others.length > 0 && !remoteActive && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent" aria-hidden />}
        </>
      }
      className="w-80 max-w-[calc(100vw-1rem)]"
    >
      {(close) => (
        <>
          <p className="px-3 pt-1.5 pb-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">{t('picker.title')}</p>
          {offline && <p className="px-3 pb-2 text-xs text-warning" role="status">{t(c.status === 'offline' ? 'status.offline' : 'status.reconnecting')}</p>}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!remoteActive}
            className="menu-item items-start"
            onClick={() => { if (remoteActive && c.selfId) c.transfer(c.selfId); close() }}
          >
            <span className={`mt-0.5 ${!remoteActive ? 'text-accent' : 'text-muted'}`}><DeviceKindIcon kind="self" /></span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate ${!remoteActive ? 'text-accent font-semibold' : ''}`}>{t('picker.thisDevice')}</span>
              <span className="block truncate text-xs text-muted">{c.deviceName}{p.current && !remoteActive ? ` · ${p.playback.isPlaying ? t('picker.playing') : t('picker.paused')}` : ''}</span>
            </span>
            {!remoteActive && <Check className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />}
          </button>
          {c.others.length > 0 && <MenuSeparator />}
          {c.others.map((d) => (
            <DeviceRow
              key={d.id}
              device={d}
              active={c.activeTarget === d.id}
              onPick={() => {
                if (c.activeTarget !== d.id) {
                  // Con algo sonando aquí se transfiere; si no, se pasa a controlar ese dispositivo
                  if (p.current && p.playback.isPlaying && !remoteActive) c.transfer(d.id)
                  else c.selectTarget(d.id)
                }
                close()
              }}
            />
          ))}
          {c.others.length === 0 && !offline && <p className="px-3 py-2 text-xs text-muted">{t('picker.empty')}</p>}
          {remoteActive && (
            <>
              <MenuSeparator />
              <button type="button" role="menuitem" className="menu-item" onClick={() => { c.selectTarget(null); close() }}>
                <span className="text-muted" aria-hidden><Unplug className="size-4" /></span>
                <span className="flex-1 truncate">{t('picker.stopControlling')}</span>
              </button>
            </>
          )}
        </>
      )}
    </Menu>
  )
}
