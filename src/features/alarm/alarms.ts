import { useEffect, useState } from 'react'

/**
 * Despertador (solo en el navegador): las alarmas se guardan en localStorage y las dispara
 * <AlarmRunner> mientras la app está abierta.
 */

export type AlarmSource =
  | { type: 'liked' }
  | { type: 'playlist'; id: string; name: string }
  | { type: 'mix'; id: string; name: string }
  | { type: 'local'; name: string }

export interface Alarm {
  id: string
  enabled: boolean
  /** "HH:MM" en hora local */
  time: string
  /** Días de la semana (0 = lunes … 6 = domingo). Vacío = una sola vez. */
  days: number[]
  label: string
  source: AlarmSource
  /** Volumen final (0-1) */
  volume: number
  /** Segundos de subida progresiva del volumen */
  fadeSeconds: number
  shuffle: boolean
  /** Momento (ms) de la última alarma disparada: evita repetirla */
  lastFired?: number
  /** Pospuesta hasta (ms) */
  snoozeUntil?: number | null
}

export interface AlarmPrefs {
  wakeLock: boolean
}

const KEY = 'yt-music-alarms'
const PREFS_KEY = 'yt-music-alarm-prefs'
const EVENT = 'alarms-changed'
export const FIRE_EVENT = 'alarm-fire-now'
export const SNOOZE_MINUTES = 10
/** Si la página estaba dormida, disparar igualmente si no han pasado más de estos minutos. */
export const GRACE_MINUTES = 10

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // sin almacenamiento: solo en memoria
  }
  window.dispatchEvent(new Event(EVENT))
}

let alarms: Alarm[] = sanitize(read<Alarm[]>(KEY, []))
let prefs: AlarmPrefs = { wakeLock: false, ...read<Partial<AlarmPrefs>>(PREFS_KEY, {}) }

function sanitize(list: unknown): Alarm[] {
  if (!Array.isArray(list)) return []
  return list.filter((a): a is Alarm => !!a && typeof a === 'object' && typeof (a as Alarm).id === 'string' && /^\d{2}:\d{2}$/.test((a as Alarm).time))
}

export function getAlarms(): Alarm[] {
  return alarms
}

export function getAlarmPrefs(): AlarmPrefs {
  return prefs
}

export function saveAlarm(alarm: Alarm): void {
  const exists = alarms.some((a) => a.id === alarm.id)
  alarms = exists ? alarms.map((a) => (a.id === alarm.id ? alarm : a)) : [...alarms, alarm]
  write(KEY, alarms)
}

export function updateAlarm(id: string, changes: Partial<Alarm>): void {
  alarms = alarms.map((a) => (a.id === id ? { ...a, ...changes } : a))
  write(KEY, alarms)
}

export function deleteAlarm(id: string): void {
  alarms = alarms.filter((a) => a.id !== id)
  write(KEY, alarms)
}

export function setAlarmPrefs(changes: Partial<AlarmPrefs>): void {
  prefs = { ...prefs, ...changes }
  write(PREFS_KEY, prefs)
}

export function newAlarmId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Hace sonar una alarma ya (botón «Probar»). */
export function fireAlarmNow(id: string): void {
  window.dispatchEvent(new CustomEvent(FIRE_EVENT, { detail: id }))
}

export function useAlarms(): { alarms: Alarm[]; prefs: AlarmPrefs } {
  const [state, setState] = useState({ alarms, prefs })
  useEffect(() => {
    const on = () => setState({ alarms, prefs })
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) alarms = sanitize(read<Alarm[]>(KEY, []))
      else if (e.key === PREFS_KEY) prefs = { wakeLock: false, ...read<Partial<AlarmPrefs>>(PREFS_KEY, {}) }
      else return
      on()
    }
    window.addEventListener(EVENT, on)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(EVENT, on)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return state
}

// ---------- Cálculo de fechas ----------

function parseTime(time: string): [number, number] {
  const [h, m] = time.split(':').map(Number)
  return [h || 0, m || 0]
}

/** Día de la semana con lunes = 0. */
export function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7
}

function at(base: Date, dayOffset: number, h: number, m: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, h, m, 0, 0)
}

/** Próxima vez que sonará (o null si está desactivada). Tiene en cuenta la alarma pospuesta. */
export function nextOccurrence(alarm: Alarm, now = new Date()): Date | null {
  if (!alarm.enabled) return null
  if (alarm.snoozeUntil && alarm.snoozeUntil > now.getTime()) return new Date(alarm.snoozeUntil)
  const [h, m] = parseTime(alarm.time)
  for (let i = 0; i <= 7; i++) {
    const d = at(now, i, h, m)
    if (d.getTime() <= now.getTime()) continue
    if (alarm.days.length === 0 || alarm.days.includes(mondayIndex(d))) return d
  }
  return null
}

/** Última hora programada ya pasada (dentro de los últimos dos días). */
export function previousOccurrence(alarm: Alarm, now = new Date()): Date | null {
  const [h, m] = parseTime(alarm.time)
  for (let i = 0; i >= -2; i--) {
    const d = at(now, i, h, m)
    if (d.getTime() > now.getTime()) continue
    if (alarm.days.length === 0 || alarm.days.includes(mondayIndex(d))) return d
  }
  return null
}

/** ¿Toca disparar ahora? Devuelve el instante programado que se dispara. */
export function dueOccurrence(alarm: Alarm, now = new Date()): number | null {
  if (!alarm.enabled) return null
  const graceMs = GRACE_MINUTES * 60_000
  if (alarm.snoozeUntil) {
    const s = alarm.snoozeUntil
    if (s <= now.getTime() && now.getTime() - s < graceMs && (alarm.lastFired ?? 0) < s) return s
  }
  const prev = previousOccurrence(alarm, now)
  if (!prev) return null
  const ts = prev.getTime()
  // Una alarma creada o editada después de su hora de hoy no debe sonar al momento
  if (now.getTime() - ts >= graceMs || (alarm.lastFired ?? 0) >= ts) return null
  return ts
}
