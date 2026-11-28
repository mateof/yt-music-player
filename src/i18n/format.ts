import i18n, { intlLocale } from './index'

/**
 * Formatos dependientes del idioma (Intl). Los formateadores se cachean por idioma y opciones.
 */

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat | Intl.ListFormat>()

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat | Intl.ListFormat>(kind: string, opts: object, make: (loc: string) => T): T {
  const loc = intlLocale()
  const key = `${kind}|${loc}|${JSON.stringify(opts)}`
  let f = cache.get(key) as T | undefined
  if (!f) {
    f = make(loc)
    cache.set(key, f)
  }
  return f
}

export function formatNumber(n: number, opts: Intl.NumberFormatOptions = {}): string {
  return cached('n', opts, (l) => new Intl.NumberFormat(l, opts)).format(n)
}

export function formatPercent(fraction: number, digits = 0): string {
  return formatNumber(fraction, { style: 'percent', maximumFractionDigits: digits })
}

/** Tamaño en bytes con la unidad adecuada (B, kB, MB, GB, TB). */
export function formatBytes(n: number): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
  let v = Math.max(0, n || 0)
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return formatNumber(v, { style: 'unit', unit: units[i], unitDisplay: 'short', maximumFractionDigits: i === 0 ? 0 : i >= 3 ? 2 : 1 })
}

export function formatDate(value: string | number | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
  if (value === null || value === undefined || value === '') return '—'
  const d = value instanceof Date ? value : new Date(value)
  if (isNaN(d.getTime())) return '—'
  return cached('d', opts, (l) => new Intl.DateTimeFormat(l, opts)).format(d)
}

export function formatDateTime(value: string | number | Date | null | undefined): string {
  return formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
}

/** Hora del día "07:30" según el idioma. */
export function formatClock(hours: number, minutes: number): string {
  const d = new Date(2000, 0, 1, hours, minutes)
  return formatDate(d, { hour: '2-digit', minute: '2-digit' })
}

/** Nombre del mes (0-11) o del día de la semana (0 = lunes). */
export function monthName(month: number, style: 'long' | 'short' | 'narrow' = 'short'): string {
  return formatDate(new Date(2024, month, 1), { month: style })
}
export function weekdayName(mondayBased: number, style: 'long' | 'short' | 'narrow' = 'short'): string {
  // 1 de enero de 2024 fue lunes
  return formatDate(new Date(2024, 0, 1 + mondayBased), { weekday: style })
}

/** "hace 5 minutos", "ayer"… */
export function timeAgo(iso: string | number | Date | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—'
  const t = new Date(iso).getTime()
  if (isNaN(t)) return '—'
  const diff = (Date.now() - t) / 1000
  const rtf = cached('r', {}, (l) => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }))
  const abs = Math.abs(diff)
  if (abs < 60) return rtf.format(-Math.round(diff), 'second')
  if (abs < 3600) return rtf.format(-Math.round(diff / 60), 'minute')
  if (abs < 86400) return rtf.format(-Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(-Math.round(diff / 86400), 'day')
  if (abs < 86400 * 365) return rtf.format(-Math.round(diff / (86400 * 30)), 'month')
  return rtf.format(-Math.round(diff / (86400 * 365)), 'year')
}

interface DurationFormatLike {
  format: (d: Record<string, number>) => string
}
type DurationFormatCtor = new (locale: string, opts: { style: 'long' | 'short' | 'narrow' }) => DurationFormatLike

/**
 * Duración legible ("1 h 5 min", "3 min 20 s") con Intl.DurationFormat donde exista
 * y, si no, con NumberFormat de unidades + ListFormat.
 */
export function formatDuration(totalSeconds: number, style: 'long' | 'short' | 'narrow' = 'short', withSeconds = false): string {
  const s = Math.max(0, Math.round(totalSeconds || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const parts: Record<string, number> = {}
  if (h) parts.hours = h
  if (m) parts.minutes = m
  // Menos de un minuto: mostrar segundos aunque no se pidan (DurationFormat omite las unidades a cero)
  if ((withSeconds && sec) || (!h && !m)) parts.seconds = sec
  const DF = (Intl as unknown as { DurationFormat?: DurationFormatCtor }).DurationFormat
  if (DF) {
    try {
      const out = new DF(intlLocale(), { style }).format(parts)
      if (out) return out
    } catch {
      // continuar con el formato alternativo
    }
  }
  const unitDisplay = style === 'long' ? 'long' : style === 'narrow' ? 'narrow' : 'short'
  const out = Object.entries(parts).map(([k, v]) => formatNumber(v, { style: 'unit', unit: k.slice(0, -1), unitDisplay }))
  return formatList(out, 'unit')
}

export function formatList(items: string[], type: 'conjunction' | 'unit' = 'conjunction'): string {
  const lf = cached('l', { type }, (l) => new Intl.ListFormat(l, { type, style: type === 'unit' ? 'narrow' : 'long' }))
  return lf.format(items)
}

/** Ordenación de textos sensible al idioma. */
export function compareText(a: string, b: string): number {
  return a.localeCompare(b, intlLocale(), { sensitivity: 'base' })
}

// Al cambiar de idioma no hace falta vaciar la caché: la clave incluye el idioma
export { i18n }
