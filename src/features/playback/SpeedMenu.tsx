import { useTranslation } from 'react-i18next'
import { Gauge, ScissorsLineDashed } from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { Menu, MenuItem, MenuSeparator } from '../../ui/primitives'
import { formatDuration, formatNumber } from '../../i18n/format'
import { RATE_OPTIONS, rateKey } from './rates'
import { usePlaybackPrefs } from './prefs'

export function formatRate(rate: number): string {
  return formatNumber(rate, { maximumFractionDigits: 2 })
}

/** Menú de velocidad (0,5×–3×) y opción "Saltar silencios". */
export function SpeedMenu({ triggerClassName = 'icon-btn icon-btn-sm' }: { triggerClassName?: string }) {
  const { t } = useTranslation('playback')
  const p = usePlayer()
  const [prefs, setPrefs] = usePlaybackPrefs()
  const rate = p.playbackRate
  const key = rateKey(p.current)
  const changed = rate !== 1
  const valueText = t('speed.valueText', { rate: formatRate(rate) })
  return (
    <Menu
      label={`${t('speed.label')} (${valueText})`}
      triggerClassName={`${triggerClassName} ${changed || prefs.skipSilence ? 'text-accent' : ''}`}
      trigger={changed ? <span className="text-xs font-bold tabular-nums min-w-7 text-center">{t('speed.value', { rate: formatRate(rate) })}</span> : <Gauge className="size-5" aria-hidden />}
    >
      {(close) => (
        <div className="w-60">
          <p className="px-3 pt-1.5 text-xs font-semibold text-muted">{t('speed.label')}</p>
          <p className="px-3 pb-1.5 text-[11px] text-subtle">
            {key?.startsWith('p:') ? t('speed.rememberPodcast') : key ? t('speed.rememberEpisode') : t('speed.notRemembered')}
          </p>
          <div className="grid grid-cols-2">
            {RATE_OPTIONS.map((r) => (
              <MenuItem key={r} checked={rate === r} onClick={() => { p.setPlaybackRate(r); close() }}>
                {r === 1 ? `${t('speed.value', { rate: formatRate(r) })} · ${t('speed.normal')}` : t('speed.value', { rate: formatRate(r) })}
              </MenuItem>
            ))}
          </div>
          <MenuSeparator />
          <MenuItem
            icon={<ScissorsLineDashed />}
            checked={prefs.skipSilence && p.canProcessAudio}
            disabled={!p.canProcessAudio}
            onClick={() => setPrefs({ skipSilence: !prefs.skipSilence })}
          >
            {t('silence.label')}
          </MenuItem>
          <p className="px-3 pb-1.5 text-[11px] text-subtle" aria-live="polite">
            {!p.canProcessAudio
              ? t('silence.unavailable')
              : prefs.skipSilence && p.silenceSaved >= 1
                ? t('silence.saved', { time: formatDuration(p.silenceSaved, 'short', true) })
                : t('silence.description')}
          </p>
        </div>
      )}
    </Menu>
  )
}
