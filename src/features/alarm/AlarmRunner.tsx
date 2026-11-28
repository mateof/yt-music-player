import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlarmClock, BellOff, Play, TimerReset } from 'lucide-react'
import { usePlayer } from '../../player/PlayerContext'
import { LocalTrack, Song, getErrorMessage, getLikedSongs, getLocalPlaylistDetail, getPlaylistDetail } from '../../services/api'
import { getMixes } from '../../services/stats'
import { Dialog, Spinner } from '../../ui/primitives'
import { formatClock } from '../../i18n/format'
import {
  Alarm, AlarmSource, FIRE_EVENT, SNOOZE_MINUTES, dueOccurrence, getAlarms, nextOccurrence, updateAlarm, useAlarms,
} from './alarms'
import { shuffled } from '../stats/MixesShelf'

const CHECK_EVERY_MS = 15_000
const FADE_STEP_MS = 250

type Loaded = { kind: 'songs'; songs: Song[] } | { kind: 'local'; playlist: string; tracks: LocalTrack[] }

async function loadSource(source: AlarmSource): Promise<Loaded> {
  switch (source.type) {
    case 'liked':
      return { kind: 'songs', songs: (await getLikedSongs(200)).tracks }
    case 'playlist':
      return { kind: 'songs', songs: (await getPlaylistDetail(source.id)).tracks }
    case 'mix': {
      const mix = (await getMixes()).find((m) => m.id === source.id)
      return { kind: 'songs', songs: mix?.tracks ?? [] }
    }
    case 'local':
      return { kind: 'local', playlist: source.name, tracks: (await getLocalPlaylistDetail(source.name)).tracks }
  }
}

/** Pitido de reserva con Web Audio si no se puede cargar la música (sin red, playlist vacía…). */
function startBeeps(): () => void {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return () => undefined
  const ctx = new Ctx()
  let stopped = false
  const beep = () => {
    if (stopped) return
    const now = ctx.currentTime
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      g.gain.setValueAtTime(0, now + i * 0.25)
      g.gain.linearRampToValueAtTime(0.25, now + i * 0.25 + 0.02)
      g.gain.linearRampToValueAtTime(0, now + i * 0.25 + 0.18)
      o.connect(g).connect(ctx.destination)
      o.start(now + i * 0.25)
      o.stop(now + i * 0.25 + 0.2)
    }
  }
  ctx.resume().catch(() => undefined)
  beep()
  const id = window.setInterval(beep, 1500)
  return () => {
    stopped = true
    window.clearInterval(id)
    ctx.close().catch(() => undefined)
  }
}

async function showNotification(title: string, body: string): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body, tag: 'yt-music-alarm', requireInteraction: true, icon: `${import.meta.env.BASE_URL}pwa-192x192.png` }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) {
      await reg.showNotification(title, options)
      return
    }
  } catch {
    // seguir con la notificación de página
  }
  try {
    new Notification(title, options)
  } catch {
    // Android Chrome solo permite notificaciones desde el service worker
  }
}

interface Ringing {
  alarm: Alarm
  loading: boolean
  blocked: boolean
  error: string | null
}

/**
 * Comprueba las alarmas mientras la app está abierta y las hace sonar: carga la música,
 * sube el volumen poco a poco y muestra un diálogo para pararla o posponerla.
 * También mantiene la pantalla encendida (Screen Wake Lock) si el usuario lo ha pedido.
 */
export function AlarmRunner() {
  const { t } = useTranslation('alarm')
  const player = usePlayer()
  const { alarms, prefs } = useAlarms()
  const [ringing, setRinging] = useState<Ringing | null>(null)
  const playerRef = useRef(player)
  playerRef.current = player
  const fadeRef = useRef<number | null>(null)
  const beepsRef = useRef<(() => void) | null>(null)
  const blockCheckRef = useRef<number | null>(null)

  const stopEffects = useCallback(() => {
    if (fadeRef.current !== null) window.clearInterval(fadeRef.current)
    fadeRef.current = null
    if (blockCheckRef.current !== null) window.clearTimeout(blockCheckRef.current)
    blockCheckRef.current = null
    beepsRef.current?.()
    beepsRef.current = null
  }, [])

  useEffect(() => stopEffects, [stopEffects])

  const startFade = useCallback((target: number, seconds: number) => {
    const p = playerRef.current
    if (fadeRef.current !== null) window.clearInterval(fadeRef.current)
    if (seconds <= 0) {
      p.setVolume(target)
      return
    }
    const start = performance.now()
    p.setVolume(0)
    fadeRef.current = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - start) / (seconds * 1000))
      playerRef.current.setVolume(target * k)
      if (k >= 1 && fadeRef.current !== null) {
        window.clearInterval(fadeRef.current)
        fadeRef.current = null
      }
    }, FADE_STEP_MS)
  }, [])

  const fire = useCallback(async (alarm: Alarm, test = false) => {
    if (!test) {
      // Las alarmas de una sola vez se desactivan al sonar (posponer las reactiva)
      updateAlarm(alarm.id, { lastFired: Date.now(), snoozeUntil: null, ...(alarm.days.length === 0 ? { enabled: false } : {}) })
    }
    stopEffects()
    setRinging({ alarm, loading: true, blocked: false, error: null })
    const [h, m] = alarm.time.split(':').map(Number)
    showNotification(t('notification.title', { time: formatClock(h, m) }), alarm.label || t('notification.body'))
    let loaded: Loaded | null = null
    let error: string | null = null
    try {
      loaded = await loadSource(alarm.source)
      if ((loaded.kind === 'songs' ? loaded.songs.length : loaded.tracks.length) === 0) error = t('ringing.emptySource')
    } catch (e) {
      error = getErrorMessage(e, t('ringing.loadFailed'))
    }
    const p = playerRef.current
    if (loaded && !error) {
      startFade(alarm.volume, alarm.fadeSeconds)
      if (loaded.kind === 'local') {
        const tracks = alarm.shuffle ? shuffled(loaded.tracks) : loaded.tracks
        p.playLocalTracks(loaded.playlist, tracks, 0)
      } else {
        p.playSongs(alarm.shuffle ? shuffled(loaded.songs) : loaded.songs, 0)
      }
      // Sin interacción previa el navegador puede bloquear el audio: ofrecer un botón grande
      blockCheckRef.current = window.setTimeout(() => {
        const cur = playerRef.current
        const suspended = cur.analyser()?.context.state === 'suspended'
        const blocked = (!cur.playback.isPlaying && !cur.playback.isLoading) || suspended
        setRinging((r) => (r && r.alarm.id === alarm.id ? { ...r, blocked } : r))
      }, 3500)
    } else {
      beepsRef.current = startBeeps()
    }
    setRinging((r) => (r && r.alarm.id === alarm.id ? { ...r, loading: false, error } : r))
  }, [startFade, stopEffects, t])

  const fireRef = useRef(fire)
  fireRef.current = fire

  // ---------- Comprobación periódica ----------
  useEffect(() => {
    let timeout: number | null = null
    const check = () => {
      const now = new Date()
      const list = getAlarms()
      for (const a of list) {
        if (dueOccurrence(a, now) !== null) {
          fireRef.current(a)
          break
        }
      }
      // Programar también un temporizador exacto para la siguiente (si la pestaña no está congelada)
      if (timeout !== null) window.clearTimeout(timeout)
      const next = list.map((a) => nextOccurrence(a, now)?.getTime() ?? Infinity).reduce((x, y) => Math.min(x, y), Infinity)
      const wait = next - now.getTime()
      if (isFinite(wait) && wait < CHECK_EVERY_MS * 2) timeout = window.setTimeout(check, Math.max(250, wait + 200))
    }
    check()
    const id = window.setInterval(check, CHECK_EVERY_MS)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    const onFireNow = (e: Event) => {
      const a = getAlarms().find((x) => x.id === (e as CustomEvent<string>).detail)
      if (a) fireRef.current(a, true)
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', check)
    window.addEventListener(FIRE_EVENT, onFireNow)
    return () => {
      window.clearInterval(id)
      if (timeout !== null) window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', check)
      window.removeEventListener(FIRE_EVENT, onFireNow)
    }
  }, [alarms])

  // ---------- Pantalla encendida (Screen Wake Lock) ----------
  const armed = alarms.some((a) => a.enabled)
  useEffect(() => {
    if (!prefs.wakeLock || !armed || !('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinel | null = null
    let disposed = false
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || sentinel) return
      try {
        const s = await navigator.wakeLock.request('screen')
        if (disposed) {
          s.release().catch(() => undefined)
          return
        }
        sentinel = s
        s.addEventListener('release', () => { sentinel = null })
      } catch {
        // Sin batería suficiente, política del sistema, etc.
      }
    }
    acquire()
    const onVis = () => { if (document.visibilityState === 'visible') acquire() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVis)
      sentinel?.release().catch(() => undefined)
    }
  }, [prefs.wakeLock, armed])

  // ---------- Acciones del diálogo ----------
  const pause = () => {
    const p = playerRef.current
    if (p.playback.isPlaying) p.togglePlay()
  }
  const stop = () => {
    stopEffects()
    pause()
    setRinging(null)
  }
  const snooze = () => {
    if (!ringing) return
    stopEffects()
    pause()
    updateAlarm(ringing.alarm.id, { enabled: true, snoozeUntil: Date.now() + SNOOZE_MINUTES * 60_000 })
    setRinging(null)
  }
  const keepListening = () => {
    beepsRef.current?.()
    beepsRef.current = null
    setRinging(null)
  }
  const unblock = () => {
    const p = playerRef.current
    // togglePlay reanuda el AudioContext dentro del gesto; si ya «sonaba» en silencio, pausar y volver a reproducir
    if (p.playback.isPlaying) p.togglePlay()
    p.togglePlay()
    setRinging((r) => (r ? { ...r, blocked: false } : r))
  }

  const a = ringing?.alarm
  const [hh, mm] = a ? a.time.split(':').map(Number) : [0, 0]

  return (
    <Dialog
      open={!!ringing}
      onClose={keepListening}
      title={<span className="inline-flex items-center gap-2"><AlarmClock className="size-6 text-accent" aria-hidden /> {t('ringing.title')}</span>}
      description={a?.label || undefined}
      sheet={false}
      dismissible={false}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={keepListening}>{t('ringing.keepListening')}</button>
          <button type="button" className="btn btn-secondary" onClick={snooze}><TimerReset className="size-4" aria-hidden /> {t('ringing.snooze', { count: SNOOZE_MINUTES })}</button>
          <button type="button" className="btn btn-primary" onClick={stop}><BellOff className="size-4" aria-hidden /> {t('ringing.stop')}</button>
        </>
      }
    >
      <div className="text-center py-2" role="alert">
        <p className="font-display text-6xl sm:text-7xl font-extrabold tabular-nums">{formatClock(hh, mm)}</p>
        {ringing?.loading && <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted"><Spinner className="size-4" /> {t('ringing.loading')}</p>}
        {ringing?.error && <p className="mt-3 text-sm text-warning">{ringing.error} {t('ringing.beeping')}</p>}
        {ringing?.blocked && (
          <div className="mt-5">
            <p className="text-sm text-muted mb-3">{t('ringing.blocked')}</p>
            <button type="button" className="btn btn-primary h-14 px-8 text-lg" onClick={unblock} autoFocus>
              <Play className="size-6 fill-current" aria-hidden /> {t('ringing.play')}
            </button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
