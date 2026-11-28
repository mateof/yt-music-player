import { useTranslation } from 'react-i18next'
import { EQ_FREQUENCIES, EQ_PRESETS, useAudioSettings } from '../../player/audioSettings'
import { Slider, Switch } from '../../ui/primitives'

function freqLabel(f: number): string {
  return f >= 1000 ? `${f / 1000}k` : String(f)
}

/** Curva de respuesta aproximada detrás de los deslizadores (decorativa). */
function ResponseCurve({ gains }: { gains: number[] }) {
  const n = gains.length
  // Mismo recorrido vertical que el pulgar: 1,25rem de etiqueta + 0,375rem de hueco y 12,5rem de pista
  const pts = gains.map((g, i) => [((i + 0.5) / n) * 100, 50 - (g / 12) * 45] as const)
  let d = `M0 ${pts[0][1]} L${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < n; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const cx = (x0 + x1) / 2
    d += ` C${cx} ${y0} ${cx} ${y1} ${x1} ${y1}`
  }
  d += ` L100 ${pts[n - 1][1]}`
  return (
    <svg className="pointer-events-none absolute inset-x-1 top-[1.625rem] h-[12.5rem] w-[calc(100%-0.5rem)] text-accent" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2="100" y1="50" y2="50" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      <path d={`${d} L100 100 L0 100 Z`} fill="currentColor" fillOpacity="0.08" />
      <path d={d} fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Ecualizador de 10 bandas con presets. Deslizadores verticales nativos (teclado y lector de pantalla). */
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
      {/* Las 10 bandas caben siempre en el ancho disponible (sin scroll lateral);
          contain:inline-size evita que su ancho mínimo ensanche la tarjeta o la página */}
      <div className={`relative w-full [contain:inline-size] ${s.eqEnabled && !disabled ? '' : 'opacity-50'}`}>
        <div className="relative flex w-full justify-between">
          <ResponseCurve gains={s.eqGains} />
          {EQ_FREQUENCIES.map((f, i) => {
            const g = s.eqGains[i]
            const signed = `${g > 0 ? '+' : g < 0 ? '−' : ''}${Math.abs(g)}`
            const db = t('eq.db', { value: signed })
            return (
              <div key={f} className="relative flex flex-col items-center gap-1.5 min-w-0 flex-1">
                {/* En pantallas estrechas solo el número (la unidad sigue en aria-valuetext) */}
                <span className="h-4 text-[11px] font-semibold tabular-nums text-muted whitespace-nowrap" aria-hidden><span className="sm:hidden">{signed}</span><span className="max-sm:hidden">{db}</span></span>
                <Slider
                  vertical
                  accent
                  min={-12}
                  max={12}
                  step={1}
                  value={g}
                  onChange={(v) => setBand(i, v)}
                  label={t('eq.band', { freq: freqLabel(f) })}
                  valueText={db}
                  disabled={disabled}
                />
                <span className="h-4 text-[11px] text-subtle" aria-hidden>{freqLabel(f)}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
