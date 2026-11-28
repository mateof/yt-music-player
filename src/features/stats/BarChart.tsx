import { useId } from 'react'
import { formatNumber } from '../../i18n/format'

interface BarChartProps {
  values: number[]
  labels: string[]
  /** Etiquetas largas para la tabla accesible (p. ej. "enero") */
  longLabels?: string[]
  caption: string
  valueLabel: string
  /** Mostrar solo una de cada N etiquetas bajo el eje (horas) */
  labelEvery?: number
  /** Colores: 'theme' (tokens de la app) o 'light' (sobre fondos de color) */
  tone?: 'theme' | 'light'
  height?: string
}

/**
 * Gráfico de barras sencillo en CSS. Las barras son decorativas para los lectores
 * de pantalla: los datos se exponen en una tabla visualmente oculta.
 */
export function BarChart({ values, labels, longLabels, caption, valueLabel, labelEvery = 1, tone = 'theme', height = 'h-40' }: BarChartProps) {
  const id = useId()
  const max = Math.max(1, ...values)
  const peak = values.indexOf(Math.max(...values))
  const bar = tone === 'light' ? 'bg-white/45' : 'bg-accent/35'
  const barPeak = tone === 'light' ? 'bg-white' : 'bg-accent'
  const muted = tone === 'light' ? 'text-white/70' : 'text-subtle'
  return (
    <figure aria-labelledby={id} className="w-full">
      <figcaption id={id} className="sr-only">{caption}</figcaption>
      <div className={`flex items-end gap-[3px] sm:gap-1 ${height}`} aria-hidden>
        {values.map((v, i) => (
          <div key={i} className="flex-1 h-full flex flex-col justify-end min-w-0" title={`${longLabels?.[i] ?? labels[i]}: ${formatNumber(v)}`}>
            <div
              className={`wr-bar rounded-t-md ${i === peak && v > 0 ? barPeak : bar}`}
              style={{ height: `${Math.max(v > 0 ? 3 : 1, (v / max) * 100)}%`, ['--i' as string]: i }}
            />
          </div>
        ))}
      </div>
      <div className={`flex gap-[3px] sm:gap-1 mt-1.5 text-[10px] sm:text-[11px] tabular-nums ${muted}`} aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className={`flex-1 min-w-0 text-center whitespace-nowrap ${labelEvery > 1 ? 'overflow-visible' : 'truncate'}`}>{i % labelEvery === 0 ? l : ''}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {values.map((v, i) => (
            <tr key={i}><th scope="row">{longLabels?.[i] ?? labels[i]}</th><td>{formatNumber(v)} {valueLabel}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
