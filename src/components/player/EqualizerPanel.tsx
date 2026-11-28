import { useTranslation } from 'react-i18next'
import { EQ_FREQUENCIES, EQ_PRESETS, useAudioSettings } from '../../player/audioSettings'
import { Slider, Switch } from '../../ui/primitives'

function freqLabel(f: number): string {
  return f >= 1000 ? `${f / 1000}k` : String(f)
}

/** Ecualizador de 10 bandas con presets. */
export function EqualizerPanel() {
  const { t } = useTranslation('player')
  const [s, update] = useAudioSettings()
  const disabled = !s.processing

  const setBand = (i: number, v: number) => {
    const gains = s.eqGains.slice()
    gains[i] = v
    update({ eqGains: gains, eqPreset: 'custom', eqEnabled: true })
  }

  return (
    <div>
      <Switch
        checked={s.eqEnabled}
        onChange={(v) => update({ eqEnabled: v })}
        label={t('tabs.eq')}
        description={disabled ? t('eq.needsProcessing') : t('eq.description')}
        disabled={disabled}
      />
      <div className="flex flex-wrap gap-2 my-3" role="radiogroup" aria-label={t('eq.presetsLabel')}>
        {Object.entries(EQ_PRESETS).map(([id, p]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={s.eqPreset === id}
            aria-pressed={s.eqPreset === id}
            disabled={disabled}
            className="chip disabled:opacity-40"
            onClick={() => update({ eqPreset: id, eqGains: p.gains, eqEnabled: true })}
          >
            {p.name}
          </button>
        ))}
        {s.eqPreset === 'custom' && <span className="chip" aria-pressed="true">{t('eq.custom')}</span>}
      </div>
      <div className={`grid grid-cols-10 gap-1 sm:gap-2 justify-items-center pt-2 ${s.eqEnabled && !disabled ? '' : 'opacity-50'}`}>
        {EQ_FREQUENCIES.map((f, i) => (
          <div key={f} className="flex flex-col items-center gap-2">
            <span className="text-[10px] tabular-nums text-muted w-8 text-center">{s.eqGains[i] > 0 ? '+' : ''}{s.eqGains[i]}</span>
            <Slider
              vertical
              accent
              min={-12}
              max={12}
              step={1}
              value={s.eqGains[i]}
              onChange={(v) => setBand(i, v)}
              label={`${freqLabel(f)} Hz`}
              valueText={`${s.eqGains[i]} dB`}
              disabled={disabled}
            />
            <span className="text-[10px] text-subtle">{freqLabel(f)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
