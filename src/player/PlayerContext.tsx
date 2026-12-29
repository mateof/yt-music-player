import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import {
  LikeStatus, LocalTrack, Segment, Song,
  getLocalCoverUrl, getLocalStreamUrl, getLoudness, getRadio, getSegments, getServerState, getStreamUrl,
  postHistory, postScrobble, prefetchSong, putServerState,
} from '../services/api'
import { isYouTubeId, useSongSeconds } from '../features/playback/songStats'
import * as Q from './queue'
import { QueueItem, QueueState, RepeatMode } from './queue'
import { getSavedPosition, isLongForm, isLongTrack, localTrackKey, markPlayed, savePosition, syncPositionsFromServer } from './positions'
import { AudioEngine, CastState } from './audioEngine'
import { getAudioSettings, normalizationGain, useAudioSettings } from './audioSettings'
import { toast } from '../ui/toast'
import { LaterServerFields, laterServerFields, mergeListenLaterFromServer } from '../features/playback/listenLater'
import { clampRate, getRememberedRate, rememberRate } from '../features/playback/rates'
import { getPlaybackPrefs, usePlaybackPrefs } from '../features/playback/prefs'
import { useSilenceSkipper } from '../features/playback/useSilenceSkipper'
import i18n from '../i18n'
import { onAudioOutputDisconnected } from '../native/audioRoute'
import { isNativeApp } from '../native/platform'
import { knownPlayableUrl, playableUrl } from '../features/offline/nativeOffline'
import { getVideoActivity, reasonText } from '../features/activity/activity'
import { noteRating } from '../features/likes/likedSongs'

const STATE_KEY = 'yt-music-player-state'
const PERSIST_TIME_EVERY_MS = 5000
const SERVER_STATE_DEBOUNCE_MS = 5000
const SERVER_STATE_MAX_ITEMS = 300
/** Canciones relacionadas que añade la reproducción automática cada vez */
const AUTOPLAY_BATCH = 20

export type SleepTimer = { mode: 'off' } | { mode: 'time'; endsAt: number } | { mode: 'end' }

export interface PlaybackState {
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  /** Segundos ya descargados (tramo que contiene la posición actual) */
  buffered: number
  volume: number
  muted: boolean
  error: string | null
}

/** Estado de reproducción sin lo que cambia varias veces por segundo (eso va en usePlayerTime). */
export type PlaybackInfo = Omit<PlaybackState, 'currentTime' | 'buffered'>

export interface PlayerTime {
  currentTime: number
  buffered: number
}

interface PersistedState {
  queue: QueueState
  volume: number
  muted: boolean
  currentTime: number
  savedAt?: number
}

/** Estado que se guarda en el servidor para continuar en otro dispositivo. */
interface ServerPlayerState extends LaterServerFields {
  queue: QueueState
  currentTime: number
  updated_at: string
  device?: string
}

export interface ResumeOffer {
  title: string
  subtitle: string
  device?: string
  updatedAt: string
  apply: () => void
  dismiss: () => void
}

function loadPersisted(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedState
    if (!parsed.queue || !Array.isArray(parsed.queue.items)) return null
    return parsed
  } catch {
    return null
  }
}

function networkUrl(item: QueueItem): string {
  return item.kind === 'remote' ? getStreamUrl(item.song.videoId) : getLocalStreamUrl(item.playlist, item.track.filename)
}

/** App Android (sin service worker): lo guardado sin conexión se reproduce desde la caché. */
const NATIVE = isNativeApp()
/** Segundos antes del final en los que se vuelve a preparar la siguiente (YouTube puede tardar hasta ~30 s). */
const NEXT_RECHECK_SECONDS = 45

/** URL que se da al motor; en Android, la copia sin conexión si ya se resolvió. */
function itemUrl(item: QueueItem): string {
  return NATIVE ? knownPlayableUrl(networkUrl(item)) : networkUrl(item)
}

/** Resuelve (en Android) la copia sin conexión antes de cargar o precargar. */
function resolveItemUrl(item: QueueItem): Promise<string> {
  return NATIVE ? playableUrl(networkUrl(item)) : Promise.resolve(networkUrl(item))
}

function clockSeconds(text: string | null | undefined): number | null {
  if (!text || !/^\d+(:[0-5]?\d){1,2}$/.test(text)) return null
  return text.split(':').reduce((total, part) => total * 60 + Number(part), 0) || null
}

function itemDuration(item: QueueItem): number | null {
  return item.kind === 'remote' ? item.song.durationSeconds || clockSeconds(item.song.duration) : item.track.durationSeconds ?? null
}

/** Clave para guardar la posición (episodios, vídeos y archivos largos) o null si es corto. */
function longFormKey(item: QueueItem, duration?: number): string | null {
  if (item.kind === 'remote') return isLongForm(item.song, duration) ? item.song.videoId : null
  return isLongTrack(item.track, duration) ? localTrackKey(item.playlist, item.track) : null
}

function positionKey(item: QueueItem): string {
  return item.kind === 'remote' ? item.song.videoId : localTrackKey(item.playlist, item.track)
}

function trimQueue(q: QueueState): QueueState {
  if (q.items.length <= SERVER_STATE_MAX_ITEMS) return q
  const start = Math.max(0, Math.min(q.pos - 50, q.items.length - SERVER_STATE_MAX_ITEMS))
  const items = q.items.slice(start, start + SERVER_STATE_MAX_ITEMS)
  return { ...q, items, original: null, pos: q.pos - start }
}

function deviceName(): string {
  const ua = navigator.userAgent
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : i18n.t('player:device.generic')
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : i18n.t('player:device.browser')
  return `${br} · ${os}`
}

export interface PlayerApi {
  queue: QueueState
  current: QueueItem | null
  currentSong: Song | null
  currentLocal: { playlist: string; track: LocalTrack } | null
  playback: PlaybackInfo
  hasNext: boolean
  hasPrevious: boolean
  sleepTimer: SleepTimer
  ratings: Record<string, LikeStatus>
  castState: CastState
  castSupported: boolean
  resumeOffer: ResumeOffer | null
  analyser: () => AnalyserNode | null
  watchLevels: AudioEngine['watchLevels']
  /** Elemento de audio que suena ahora (para sincronizar el vídeo) */
  mediaElement: () => HTMLMediaElement | null

  playSongs: (songs: Song[], index: number) => void
  playLocalTracks: (playlist: string, tracks: LocalTrack[], index: number) => void
  playNextSongs: (songs: Song[]) => void
  addSongsToQueue: (songs: Song[]) => void
  startRadio: (song: Song) => Promise<void>
  togglePlay: () => void
  seek: (time: number) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  next: () => void
  previous: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  jumpTo: (pos: number) => void
  removeAt: (pos: number) => void
  move: (from: number, to: number) => void
  clearUpcoming: () => void
  stop: () => void
  setSleepTimer: (minutes: number | 'end' | null) => void
  setRating: (videoId: string, rating: LikeStatus) => void
  isCurrentSong: (song: Song) => boolean
  isCurrentLocal: (playlist: string, filename: string) => boolean
  promptCast: () => Promise<void>

  // v1.3.0: velocidad, saltar silencios y reducción de voz (karaoke)
  playbackRate: number
  setPlaybackRate: (rate: number) => void
  /** La fiesta (anfitrión con auto-avance) decide la siguiente: no añadir relacionadas. */
  setAutoplayBlocked: (blocked: boolean) => void
  /** Segundos ahorrados saltando silencios en esta sesión. */
  silenceSaved: number
  /** El procesado Web Audio está activado (necesario para saltar silencios y reducir la voz). */
  canProcessAudio: boolean
  vocalReduction: boolean
  setVocalReduction: (on: boolean) => void
}

const PlayerContext = createContext<PlayerApi | null>(null)
// Aparte, para que las listas y los botones no se vuelvan a pintar con cada avance del tiempo
const PlayerTimeContext = createContext<PlayerTime>({ currentTime: 0, buffered: 0 })

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('usePlayer must be used inside <PlayerProvider>')
  return ctx
}

/** Posición y búfer actuales (cambian varias veces por segundo: úsalo solo donde se pinten). */
export function usePlayerTime(): PlayerTime {
  return useContext(PlayerTimeContext)
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return !(tag === 'INPUT' && (target as HTMLInputElement).type === 'range')
  }
  return target.isContentEditable
}

/** Seguimiento de la reproducción actual para scrobbling, historial y SponsorBlock. */
interface TrackSession {
  uid: string
  listened: number
  lastTime: number
  nowPlayingSent: boolean
  scrobbled: boolean
  historySent: boolean
  startedAt: number
  segments: Segment[]
  /** Ya se ha vuelto a pedir la siguiente cerca del final */
  nextRechecked?: boolean
}

/**
 * Carátula para la notificación y la pantalla de bloqueo: la de la canción; en las descargas, la
 * incrustada en el archivo o, si no tiene, la del vídeo de YouTube del que se bajó.
 */
function mediaArtwork(item: QueueItem): MediaImage[] {
  if (item.kind === 'remote') {
    const thumb = item.song.thumbnail
    return thumb ? [{ src: thumb.replace(/=w\d+-h\d+/, '=w512-h512'), sizes: '512x512', type: 'image/jpeg' }] : []
  }
  if (item.track.hasCover) return [{ src: getLocalCoverUrl(item.playlist, item.track.filename) }]
  const id = item.track.videoId
  return id && /^[\w-]{11}$/.test(id) ? [{ src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }] : []
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const persisted = useMemo(loadPersisted, [])
  const [settings] = useAudioSettings()
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const engineRef = useRef<AudioEngine | null>(null)
  if (engineRef.current === null) engineRef.current = new AudioEngine(getAudioSettings().processing)
  const engine = engineRef.current

  const loadedUidRef = useRef<string | null>(null)
  const pendingSeekRef = useRef<number | null>(persisted?.currentTime ?? null)
  const lastPersistRef = useRef(0)
  const lastPositionSaveRef = useRef(0)
  const sessionRef = useRef<TrackSession | null>(null)
  const serverStateReadyRef = useRef(false)

  const [queue, setQueueState] = useState<QueueState>(() => persisted?.queue ?? Q.EMPTY_QUEUE)
  const queueRef = useRef(queue)

  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    isPlaying: false,
    isLoading: false,
    currentTime: persisted?.currentTime ?? 0,
    duration: 0,
    buffered: 0,
    volume: persisted?.volume ?? 1,
    muted: persisted?.muted ?? false,
    error: null,
  }))
  const playbackRef = useRef(playback)
  playbackRef.current = playback

  const [sleepTimer, setSleepTimerState] = useState<SleepTimer>({ mode: 'off' })
  const sleepRef = useRef(sleepTimer)
  sleepRef.current = sleepTimer
  const [ratings, setRatings] = useState<Record<string, LikeStatus>>({})
  const [castState, setCastState] = useState<CastState>(engine.castState)
  const [resumeOffer, setResumeOffer] = useState<ResumeOffer | null>(null)

  const commit = useCallback((next: QueueState) => {
    queueRef.current = next
    setQueueState(next)
  }, [])

  // ---------- Ajustes de audio → motor ----------
  useEffect(() => {
    engine.setProcessing(settings.processing)
    engine.setEq(settings.eqEnabled, settings.eqGains)
    engine.setCrossfade(settings.crossfade)
  }, [engine, settings.processing, settings.eqEnabled, settings.eqGains, settings.crossfade])

  useEffect(() => {
    engine.setVolume(playback.volume)
    engine.setMuted(playback.muted)
  }, [engine, playback.volume, playback.muted])

  // ---------- Persistencia local ----------
  const persist = useCallback((currentTime?: number) => {
    const data: PersistedState = {
      queue: queueRef.current,
      volume: playbackRef.current.volume,
      muted: playbackRef.current.muted,
      currentTime: currentTime ?? engine.currentTime ?? 0,
      savedAt: Date.now(),
    }
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(data))
    } catch {
      // ignorar
    }
  }, [engine])

  useEffect(() => {
    persist()
  }, [queue, playback.volume, playback.muted, persist])

  // ---------- Estado en el servidor (continuar en otro dispositivo) ----------
  const pushServerState = useCallback(() => {
    if (!settingsRef.current.syncServer || !serverStateReadyRef.current) return
    const q = queueRef.current
    if (q.items.length === 0) return
    const payload: ServerPlayerState = {
      queue: trimQueue(q),
      currentTime: Math.round(engine.currentTime || playbackRef.current.currentTime || 0),
      updated_at: new Date().toISOString(),
      device: deviceName(),
      // Conservar la lista "Escuchar más tarde", que vive en el mismo documento
      ...laterServerFields(),
    }
    putServerState(payload).catch(() => undefined)
  }, [engine])

  useEffect(() => {
    if (!serverStateReadyRef.current) return
    const id = window.setTimeout(pushServerState, SERVER_STATE_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [queue, pushServerState])

  useEffect(() => {
    if (!playback.isPlaying) return
    const id = window.setInterval(pushServerState, 30_000)
    return () => window.clearInterval(id)
  }, [playback.isPlaying, pushServerState])

  // ---------- Carga y reproducción ----------
  const safePlay = useCallback(() => {
    engine.play().catch((err: unknown) => {
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'AbortError') return
      if (name === 'NotAllowedError') {
        setPlayback((p) => ({ ...p, isPlaying: false, isLoading: false }))
        return
      }
      setPlayback((p) => ({ ...p, isLoading: false, isPlaying: false, error: i18n.t('player:errors.playback') }))
    })
  }, [engine])

  /** Normalización: ganancia a aplicar a un elemento de la cola. */
  const resolveNorm = useCallback(async (item: QueueItem): Promise<number> => {
    const s = settingsRef.current
    if (!s.normalize) return 1
    const canBoost = engine.processingActive
    if (item.kind === 'local') return normalizationGain(item.track.loudnessDb, canBoost)
    const db = await getLoudness(item.song.videoId)
    return normalizationGain(db, canBoost)
  }, [engine])

  const startSession = useCallback((item: QueueItem) => {
    const session: TrackSession = {
      uid: item.uid,
      listened: 0,
      lastTime: 0,
      nowPlayingSent: false,
      scrobbled: false,
      historySent: false,
      startedAt: Math.floor(Date.now() / 1000),
      segments: [],
    }
    sessionRef.current = session
    if (item.kind === 'remote' && settingsRef.current.sponsorBlock) {
      getSegments(item.song.videoId).then((segs) => {
        if (sessionRef.current?.uid === session.uid) session.segments = segs.filter((s) => s.end - s.start >= 1)
      })
    }
  }, [])

  /** Prepara la siguiente canción: el servidor la descarga a caché y el motor la precarga. */
  const prepareNext = useCallback(() => {
    const q = queueRef.current
    const cur = Q.currentItem(q)
    const upcoming = Q.peekNext(q)
    if (!cur || !upcoming || upcoming.uid === cur.uid) return
    if (upcoming.kind === 'remote') prefetchSong(upcoming.song.videoId)
    const s = settingsRef.current
    if (s.gapless || s.crossfade > 0) {
      Promise.all([resolveNorm(upcoming), resolveItemUrl(upcoming)]).then(([g, url]) => engine.preload(url, g))
    }
  }, [engine, resolveNorm])

  const load = useCallback((item: QueueItem | null, autoplay: boolean, resumeAt?: number | null) => {
    if (!item) return
    loadedUidRef.current = item.uid
    const saved = getSavedPosition(positionKey(item))
    pendingSeekRef.current = resumeAt ?? saved ?? null
    setPlayback((p) => ({ ...p, isLoading: true, error: null, currentTime: pendingSeekRef.current ?? 0, duration: itemDuration(item) ?? 0, buffered: 0 }))
    const start = (url: string) => {
      const preloaded = engine.isPreloaded(url)
      engine.load(url, { autoplay, normGain: preloaded ? undefined : 1 })
      if (preloaded && pendingSeekRef.current) {
        engine.seek(pendingSeekRef.current)
        pendingSeekRef.current = null
      }
    }
    if (NATIVE) {
      resolveItemUrl(item).then((url) => { if (loadedUidRef.current === item.uid) start(url) })
    } else {
      start(itemUrl(item))
    }
    resolveNorm(item).then((g) => {
      if (loadedUidRef.current === item.uid) engine.setNormalization(g)
    })
    startSession(item)
  }, [engine, resolveNorm, startSession])

  const stop = useCallback(() => {
    engine.stop()
    loadedUidRef.current = null
    sessionRef.current = null
    setPlayback((p) => ({ ...p, isPlaying: false, isLoading: false, currentTime: 0, duration: 0, buffered: 0, error: null }))
  }, [engine])

  const goTo = useCallback((next: QueueState | null, autoplay = true) => {
    if (!next) return
    commit(next)
    const item = Q.currentItem(next)
    if (!item) {
      stop()
      return
    }
    if (item.uid === loadedUidRef.current) {
      engine.seek(0)
      startSession(item)
      if (autoplay) safePlay()
      return
    }
    load(item, autoplay)
  }, [commit, engine, load, safePlay, startSession, stop])

  const goToRef = useRef(goTo)
  goToRef.current = goTo

  // ---------- Reproducción automática: relacionadas al acabar la cola ----------
  const autoplayBlockedRef = useRef(false)
  const autoFetchRef = useRef<{ uid: string; promise: Promise<boolean> } | null>(null)

  /**
   * Si suena la última de la cola y no hay "repetir", añade canciones relacionadas con ella
   * (la radio de YouTube Music). Se llama al empezar cada canción, para que la siguiente pueda
   * precargarse (sin pausa ni fundido roto), y al terminar la cola por si falló antes.
   * Devuelve true si añadió algo.
   */
  const extendWithAutoplay = useCallback((): Promise<boolean> => {
    const q = queueRef.current
    const cur = Q.currentItem(q)
    if (!cur || q.repeat !== 'off' || q.pos < q.items.length - 1) return Promise.resolve(false)
    if (!getPlaybackPrefs().autoplay || autoplayBlockedRef.current) return Promise.resolve(false)
    // Podcasts y vídeos largos no tienen "relacionadas" musicales
    if (cur.kind === 'remote' && isLongForm(cur.song)) return Promise.resolve(false)
    const seed = Q.itemVideoId(cur)
    if (!seed) return Promise.resolve(false)
    if (autoFetchRef.current?.uid === cur.uid) return autoFetchRef.current.promise
    const promise = getRadio(seed).then((tracks) => {
      const now = queueRef.current
      // Mientras tanto cambió la cola (otra canción, se añadieron más, se activó repetir…)
      if (Q.currentItem(now)?.uid !== cur.uid || now.pos < now.items.length - 1 || now.repeat !== 'off') return false
      const seen = new Set(now.items.map(Q.itemVideoId).filter(Boolean))
      const fresh = tracks.filter((t) => t.videoId && !seen.has(t.videoId) && !isLongForm(t)).slice(0, AUTOPLAY_BATCH)
      if (!fresh.length) return false
      commit(Q.addToQueue(now, fresh.map(Q.autoItem)))
      prepareNext()
      return true
    }).catch(() => {
      // Permitir reintentarlo (p. ej. al terminar la canción)
      if (autoFetchRef.current?.uid === cur.uid) autoFetchRef.current = null
      return false
    })
    autoFetchRef.current = { uid: cur.uid, promise }
    return promise
  }, [commit, prepareNext])
  const extendRef = useRef(extendWithAutoplay)
  extendRef.current = extendWithAutoplay

  const setAutoplayBlocked = useCallback((blocked: boolean) => {
    autoplayBlockedRef.current = blocked
  }, [])

  // ---------- Eventos del motor ----------
  useEffect(() => {
    const offs = [
      engine.on('buffer', (b) => {
        const buffered = b as number
        setPlayback((p) => (Math.abs(p.buffered - buffered) < 0.25 ? p : { ...p, buffered }))
      }),
      engine.on('time', (t) => {
        const time = t as number
        const total = engine.duration
        setPlayback((p) => ({ ...p, currentTime: time, duration: isFinite(total) && total > 0 ? total : p.duration }))
        const now = Date.now()
        if (now - lastPersistRef.current > PERSIST_TIME_EVERY_MS) {
          lastPersistRef.current = now
          persist(time)
        }
        const cur = Q.currentItem(queueRef.current)
        if (!cur) return
        const d = engine.duration
        const posKey = now - lastPositionSaveRef.current > PERSIST_TIME_EVERY_MS ? longFormKey(cur, d) : null
        if (posKey) {
          lastPositionSaveRef.current = now
          savePosition(posKey, time, d)
        }
        // Tiempo escuchado (sin contar saltos) para scrobbling e historial
        const ses = sessionRef.current
        if (ses && ses.uid === cur.uid) {
          const delta = time - ses.lastTime
          if (delta > 0 && delta < 2.5) ses.listened += delta
          ses.lastTime = time
          const dur = isFinite(d) && d > 0 ? d : itemDuration(cur) ?? 0
          // La siguiente se pide al empezar esta; cerca del final se vuelve a pedir por si el
          // servidor estaba ocupado o la cola ha cambiado (si ya está lista, no cuesta nada).
          if (!ses.nextRechecked && dur > 0 && dur - time <= NEXT_RECHECK_SECONDS && ses.listened > 5) {
            ses.nextRechecked = true
            prepareNext()
          }
          if (!ses.historySent && (ses.listened >= 30 || (dur > 0 && ses.listened >= dur * 0.5))) {
            ses.historySent = true
            if (settingsRef.current.syncServer) {
              postHistory(cur.kind === 'remote'
                ? { videoId: cur.song.videoId, title: cur.song.title, artist: cur.song.artist, album: cur.song.album?.name ?? null, thumbnail: cur.song.thumbnail, durationSeconds: Math.round(dur) || null, source: 'remote' }
                : { videoId: cur.track.videoId || `local:${cur.playlist}/${cur.track.filename}`, title: cur.track.title, artist: cur.track.artist || cur.playlist, album: cur.track.album ?? null, thumbnail: null, durationSeconds: Math.round(dur) || null, source: 'local' })
            }
          }
          if (!ses.scrobbled && dur > 30 && ses.listened >= Math.min(dur * 0.5, 240)) {
            ses.scrobbled = true
            const meta = cur.kind === 'remote'
              ? { videoId: cur.song.videoId, title: cur.song.title, artist: cur.song.artist, album: cur.song.album?.name ?? null }
              : { videoId: cur.track.videoId || '', title: cur.track.tagTitle || cur.track.title, artist: cur.track.artist || '', album: cur.track.album ?? null }
            if (meta.artist) postScrobble({ ...meta, durationSeconds: Math.round(dur), timestamp: ses.startedAt, type: 'scrobble' })
          }
          // SponsorBlock: saltar partes no musicales
          if (ses.segments.length && settingsRef.current.sponsorBlock) {
            const seg = ses.segments.find((s) => time >= s.start && time < s.end - 0.5)
            if (seg) {
              if (isFinite(d) && seg.end >= d - 1) {
                engine.seek(d - 0.05)
              } else {
                engine.seek(seg.end)
              }
              toast(i18n.t('player:toast.skippedSegment', { seconds: Math.round(seg.end - seg.start) }), 'info', { timeout: 3000 })
            }
          }
        }
      }),
      engine.on('meta', (dur) => {
        const d = dur as number
        const seekTo = pendingSeekRef.current
        const total = isFinite(d) ? d : playbackRef.current.duration || Infinity
        if (seekTo && !isNaN(d) && seekTo > 1 && seekTo < total - 5) {
          pendingSeekRef.current = null
          engine.seek(seekTo)
        } else if (!isNaN(d)) {
          pendingSeekRef.current = null
        }
        if (isFinite(d) && d > 0) setPlayback((p) => ({ ...p, duration: d }))
      }),
      engine.on('play', () => {
        setPlayback((p) => ({ ...p, isPlaying: true, error: null }))
        const cur = Q.currentItem(queueRef.current)
        const ses = sessionRef.current
        if (cur && ses && ses.uid === cur.uid && !ses.nowPlayingSent) {
          ses.nowPlayingSent = true
          const meta = cur.kind === 'remote'
            ? { videoId: cur.song.videoId, title: cur.song.title, artist: cur.song.artist, album: cur.song.album?.name ?? null }
            : { videoId: cur.track.videoId || '', title: cur.track.tagTitle || cur.track.title, artist: cur.track.artist || '', album: cur.track.album ?? null }
          if (meta.artist) postScrobble({ ...meta, durationSeconds: itemDuration(cur), type: 'nowplaying' })
          prepareNext()
          extendRef.current()
        }
      }),
      engine.on('pause', () => {
        setPlayback((p) => ({ ...p, isPlaying: false }))
        persist(engine.currentTime)
        const cur = Q.currentItem(queueRef.current)
        const posKey = cur ? longFormKey(cur, engine.duration) : null
        if (posKey) savePosition(posKey, engine.currentTime, engine.duration, true)
        pushServerState()
      }),
      engine.on('waiting', () => setPlayback((p) => ({ ...p, isLoading: true }))),
      engine.on('ready', () => setPlayback((p) => ({ ...p, isLoading: false }))),
      engine.on('error', () => {
        loadedUidRef.current = null
        setPlayback((p) => ({ ...p, isLoading: false, isPlaying: false, error: i18n.t('player:errors.playback') }))
        // Preguntar al servidor por qué (el último fallo de yt-dlp de ese vídeo)
        const cur = Q.currentItem(queueRef.current)
        const videoId = cur?.kind === 'remote' ? cur.song.videoId : null
        if (!videoId) return
        getVideoActivity(videoId)
          .then((a) => {
            if (!a.lastFailure || Q.currentItem(queueRef.current)?.uid !== cur?.uid) return
            const error = i18n.t('player:errors.playbackReason', { reason: reasonText(a.lastFailure.reason) })
            setPlayback((p) => (p.error ? { ...p, error } : p))
          })
          .catch(() => {
            // servidor antiguo o sin conexión: se queda el mensaje genérico
          })
      }),
      engine.on('nearend', () => {
        // Crossfade: empezar la siguiente antes de que acabe la actual
        const s = settingsRef.current
        if (s.crossfade <= 0 || sleepRef.current.mode === 'end') return
        const q = queueRef.current
        if (q.repeat === 'one') return
        const nextState = Q.next(q, true)
        const nextItem = nextState ? Q.currentItem(nextState) : null
        if (!nextState || !nextItem) return
        const url = itemUrl(nextItem)
        if (!engine.isPreloaded(url)) return
        const cur = Q.currentItem(q)
        const curKey = cur ? longFormKey(cur, engine.duration) : null
        if (curKey) markPlayed(curKey, engine.duration)
        if (engine.crossfadeToPreloaded()) {
          commit(nextState)
          loadedUidRef.current = nextItem.uid
          setPlayback((p) => ({ ...p, currentTime: 0, duration: itemDuration(nextItem) ?? 0 }))
          resolveNorm(nextItem).then((g) => {
            if (loadedUidRef.current === nextItem.uid) engine.setNormalization(g)
          })
          startSession(nextItem)
          const ses = sessionRef.current
          if (ses) ses.nowPlayingSent = false
          // El evento play no se repite: forzar las acciones de inicio
          window.setTimeout(() => {
            const sess = sessionRef.current
            if (sess && sess.uid === nextItem.uid && !sess.nowPlayingSent) {
              sess.nowPlayingSent = true
              prepareNext()
            }
          }, 500)
        }
      }),
      engine.on('ended', () => {
        const cur = Q.currentItem(queueRef.current)
        const curKey = cur ? longFormKey(cur, engine.duration) : null
        if (curKey) markPlayed(curKey, engine.duration)
        if (sleepRef.current.mode === 'end') {
          setSleepTimerState({ mode: 'off' })
          setPlayback((p) => ({ ...p, isPlaying: false }))
          return
        }
        const next = Q.next(queueRef.current, true)
        if (next) {
          goToRef.current(next, true)
          return
        }
        // Fin de la cola: seguir con relacionadas si la reproducción automática está activa
        const endedUid = cur?.uid
        setPlayback((p) => ({ ...p, isPlaying: false }))
        extendRef.current().then((added) => {
          const after = added && Q.currentItem(queueRef.current)?.uid === endedUid ? Q.next(queueRef.current, true) : null
          if (after) goToRef.current(after, true)
          else setPlayback((p) => ({ ...p, isPlaying: false, currentTime: 0 }))
        })
      }),
      engine.on('cast', (s) => {
        setCastState(s as CastState)
        if (s === 'connected') toast(i18n.t('player:cast.toastConnected'), 'success')
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [engine, persist, prepareNext, pushServerState, commit, resolveNorm, startSession])

  useEffect(() => () => engine.dispose(), [engine])

  // ---------- Arranque: posiciones y estado remoto ----------
  useEffect(() => {
    syncPositionsFromServer()
    if (!getAudioSettings().syncServer) {
      serverStateReadyRef.current = true
      return
    }
    let cancelled = false
    getServerState<ServerPlayerState>().then((remote) => {
      if (cancelled) return
      serverStateReadyRef.current = true
      const st = remote.state
      mergeListenLaterFromServer(st)
      if (!st || !st.queue || !Array.isArray(st.queue.items) || st.queue.items.length === 0) return
      const remoteAt = new Date(st.updated_at || remote.updated_at || 0).getTime()
      const localAt = loadPersisted()?.savedAt ?? 0
      if (!remoteAt || remoteAt <= localAt + 5000) return
      const remoteCur = Q.currentItem(st.queue)
      const localCur = Q.currentItem(queueRef.current)
      if (!remoteCur) return
      const same = localCur && Q.itemKey(localCur) === Q.itemKey(remoteCur) && Math.abs((pendingSeekRef.current ?? 0) - st.currentTime) < 30
      if (same) return
      setResumeOffer({
        title: Q.itemTitle(remoteCur),
        subtitle: Q.itemSubtitle(remoteCur),
        device: st.device,
        updatedAt: new Date(remoteAt).toISOString(),
        apply: () => {
          setResumeOffer(null)
          const q: QueueState = { ...st.queue, items: st.queue.items.map((i) => ({ ...i, uid: Q.newUid() })) }
          commit(q)
          const item = Q.currentItem(q)
          if (item) load(item, true, st.currentTime)
        },
        dismiss: () => setResumeOffer(null),
      })
    }).catch(() => {
      serverStateReadyRef.current = true
    })
    return () => {
      cancelled = true
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Acciones públicas ----------
  const playSongs = useCallback((songs: Song[], index: number) => {
    const playable = songs.filter((s) => s.videoId)
    if (playable.length === 0) return
    engine.ensureGraph()
    const target = songs[index]
    const start = target ? Math.max(0, playable.findIndex((s) => s.videoId === target.videoId)) : 0
    goTo(Q.setQueue(queueRef.current, playable.map(Q.remoteItem), start))
  }, [engine, goTo])

  const playLocalTracks = useCallback((playlist: string, tracks: LocalTrack[], index: number) => {
    if (tracks.length === 0) return
    engine.ensureGraph()
    const cur = Q.currentItem(queueRef.current)
    const target = tracks[index]
    if (cur?.kind === 'local' && cur.playlist === playlist && target && cur.track.filename === target.filename && loadedUidRef.current === cur.uid) {
      if (engine.paused) safePlay()
      else engine.pause()
      return
    }
    goTo(Q.setQueue(queueRef.current, tracks.map((t) => Q.localItem(playlist, t)), index))
  }, [engine, goTo, safePlay])

  const playNextSongs = useCallback((songs: Song[]) => {
    const wasEmpty = queueRef.current.items.length === 0
    const next = Q.playNext(queueRef.current, songs.filter((s) => s.videoId).map(Q.remoteItem))
    if (wasEmpty) goTo(next)
    else {
      commit(next)
      prepareNext()
    }
  }, [commit, goTo, prepareNext])

  const addSongsToQueue = useCallback((songs: Song[]) => {
    const wasEmpty = queueRef.current.items.length === 0
    const next = Q.addToQueue(queueRef.current, songs.filter((s) => s.videoId).map(Q.remoteItem))
    if (wasEmpty) goTo(next)
    else {
      commit(next)
      prepareNext()
    }
  }, [commit, goTo, prepareNext])

  const startRadio = useCallback(async (song: Song) => {
    const tracks = await getRadio(song.videoId)
    const list = tracks.some((t) => t.videoId === song.videoId) ? tracks : [song, ...tracks]
    const idx = list.findIndex((t) => t.videoId === song.videoId)
    const cur = Q.currentItem(queueRef.current)
    const alreadyPlaying = cur?.kind === 'remote' && cur.song.videoId === song.videoId && loadedUidRef.current === cur.uid
    if (alreadyPlaying && cur) {
      const rest = list.filter((t) => t.videoId !== song.videoId).map(Q.remoteItem)
      commit({ ...queueRef.current, items: [cur, ...rest], original: queueRef.current.shuffle ? [cur, ...rest] : null, pos: 0 })
      prepareNext()
      return
    }
    goTo(Q.setQueue(queueRef.current, list.map(Q.remoteItem), Math.max(idx, 0)))
  }, [commit, goTo, prepareNext])

  const togglePlay = useCallback(() => {
    const cur = Q.currentItem(queueRef.current)
    if (!cur) return
    engine.ensureGraph()
    if (loadedUidRef.current !== cur.uid) {
      load(cur, true, pendingSeekRef.current ?? playbackRef.current.currentTime)
      return
    }
    if (engine.paused) safePlay()
    else engine.pause()
  }, [engine, load, safePlay])

  const seek = useCallback((time: number) => {
    if (!isFinite(time)) return
    if (loadedUidRef.current === null || !engine.hasMetadata) {
      pendingSeekRef.current = time
      setPlayback((p) => ({ ...p, currentTime: time }))
      return
    }
    engine.seek(time)
    const ses = sessionRef.current
    if (ses) ses.lastTime = engine.currentTime
    setPlayback((p) => ({ ...p, currentTime: engine.currentTime }))
  }, [engine])

  const setVolume = useCallback((volume: number) => {
    const v = Math.max(0, Math.min(1, volume))
    setPlayback((p) => ({ ...p, volume: v, muted: false }))
  }, [])

  const toggleMute = useCallback(() => {
    setPlayback((p) => ({ ...p, muted: !p.muted }))
  }, [])

  const next = useCallback(() => goTo(Q.next(queueRef.current, false)), [goTo])

  const previous = useCallback(() => {
    if (loadedUidRef.current && engine.currentTime > 3) {
      engine.seek(0)
      return
    }
    goTo(Q.previous(queueRef.current))
  }, [engine, goTo])

  const toggleShuffle = useCallback(() => {
    commit(Q.toggleShuffle(queueRef.current))
    prepareNext()
  }, [commit, prepareNext])
  const cycleRepeat = useCallback(() => commit(Q.cycleRepeat(queueRef.current)), [commit])
  const jumpTo = useCallback((pos: number) => goTo(Q.jumpTo(queueRef.current, pos)), [goTo])

  const removeAt = useCallback((pos: number) => {
    const state = queueRef.current
    const removingCurrent = pos === state.pos
    const nextState = Q.removeAt(state, pos)
    if (removingCurrent) goTo(nextState, playbackRef.current.isPlaying)
    else {
      commit(nextState)
      prepareNext()
    }
  }, [commit, goTo, prepareNext])

  const move = useCallback((from: number, to: number) => {
    commit(Q.move(queueRef.current, from, to))
    prepareNext()
  }, [commit, prepareNext])
  const clearUpcoming = useCallback(() => commit(Q.clearUpcoming(queueRef.current)), [commit])

  // ---------- Temporizador de apagado ----------
  const setSleepTimer = useCallback((minutes: number | 'end' | null) => {
    if (minutes === null) setSleepTimerState({ mode: 'off' })
    else if (minutes === 'end') setSleepTimerState({ mode: 'end' })
    else setSleepTimerState({ mode: 'time', endsAt: Date.now() + minutes * 60_000 })
  }, [])

  useEffect(() => {
    if (sleepTimer.mode !== 'time') return
    const ms = Math.max(0, sleepTimer.endsAt - Date.now())
    const id = window.setTimeout(() => {
      engine.pause()
      setSleepTimerState({ mode: 'off' })
      toast(i18n.t('player:sleep.toastStopped'), 'info')
    }, ms)
    return () => window.clearTimeout(id)
  }, [engine, sleepTimer])

  const setRating = useCallback((videoId: string, rating: LikeStatus) => {
    setRatings((r) => ({ ...r, [videoId]: rating }))
    noteRating(videoId, rating)
  }, [])

  const promptCast = useCallback(async () => {
    if (engine.hasGraph) {
      toast(i18n.t('player:cast.processingWarning'), 'info', { timeout: 6000 })
    }
    try {
      await engine.promptCast()
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      if (name === 'NotAllowedError' || name === 'AbortError') return
      toast(name === 'NotFoundError' ? i18n.t('player:cast.notFound') : i18n.t('player:cast.unsupported'), 'error')
    }
  }, [engine])

  // ---------- Derivados ----------
  const current = Q.currentItem(queue)
  const currentId = current ? Q.itemVideoId(current) : null
  const listedSeconds = current ? itemDuration(current) : null
  const askedSeconds = useSongSeconds(playback.duration === 0 && !listedSeconds && isYouTubeId(currentId) ? currentId : null)
  const fallbackSeconds = listedSeconds || askedSeconds
  useEffect(() => {
    if (fallbackSeconds) setPlayback((p) => (p.duration > 0 ? p : { ...p, duration: fallbackSeconds }))
  }, [fallbackSeconds, playback.duration, current?.uid])

  // ---------- Velocidad (recordada por podcast/episodio), saltar silencios y reducción de voz ----------
  const [playbackRate, setRateState] = useState(1)
  useEffect(() => {
    const r = getRememberedRate(Q.currentItem(queueRef.current))
    setRateState(r)
    engine.setPlaybackRate(r)
  }, [engine, current?.uid])

  const setPlaybackRate = useCallback((rate: number) => {
    const r = clampRate(rate)
    setRateState(r)
    engine.setPlaybackRate(r)
    rememberRate(Q.currentItem(queueRef.current), r)
  }, [engine])

  const [playbackPrefs] = usePlaybackPrefs()
  // Llegar a la última mientras suena (vaciar la cola, saltar a ella, quitar "repetir", activar la
  // opción…): añadir ya las relacionadas para que la siguiente se precargue
  useEffect(() => {
    if (playbackPrefs.autoplay && playback.isPlaying) extendRef.current()
  }, [playbackPrefs.autoplay, playback.isPlaying, queue.pos, queue.items.length, queue.repeat])
  const silenceSaved = useSilenceSkipper(engine, playbackPrefs.skipSilence && settings.processing && !!current, playback.isPlaying, playback.volume, playback.muted)

  const [vocalReduction, setVocalState] = useState(false)
  const setVocalReduction = useCallback((on: boolean) => {
    const ok = engine.setVocalReduction(on)
    setVocalState(on && ok)
    if (on && !ok) toast(i18n.t('playback:vocal.unavailable'), 'error')
  }, [engine])
  const currentSong = current?.kind === 'remote' ? current.song : null
  const currentLocal = useMemo(() => (current?.kind === 'local' ? { playlist: current.playlist, track: current.track } : null), [current])

  const isCurrentSong = useCallback((song: Song) => currentSong?.videoId === song.videoId, [currentSong])
  const isCurrentLocal = useCallback(
    (playlist: string, filename: string) => currentLocal?.playlist === playlist && currentLocal.track.filename === filename,
    [currentLocal]
  )

  // ---------- Media Session ----------
  const actionsRef = useRef({ togglePlay, next, previous, seek })
  actionsRef.current = { togglePlay, next, previous, seek }

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    if (!current) {
      ms.metadata = null
      return
    }
    ms.metadata = new MediaMetadata({
      title: Q.itemTitle(current),
      artist: current.kind === 'local' ? current.track.artist || current.playlist : Q.itemSubtitle(current),
      album: current.kind === 'remote' ? current.song.album?.name ?? '' : current.track.album ?? current.playlist,
      artwork: mediaArtwork(current),
    })
  }, [current])

  // App Android: al desconectar los auriculares (Bluetooth o cable) se pausa en vez de seguir por el altavoz
  // (no si se está enviando a un Chromecast: ese audio no sale por los auriculares)
  useEffect(() => onAudioOutputDisconnected(() => { if (!engine.paused && engine.castState !== 'connected') engine.pause() }), [engine])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => actionsRef.current.togglePlay()],
      ['pause', () => engine.pause()],
      ['previoustrack', () => actionsRef.current.previous()],
      ['nexttrack', () => actionsRef.current.next()],
      ['seekbackward', (d) => actionsRef.current.seek(engine.currentTime - (d.seekOffset ?? 10))],
      ['seekforward', (d) => actionsRef.current.seek(engine.currentTime + (d.seekOffset ?? 10))],
      ['seekto', (d) => { if (d.seekTime !== undefined) actionsRef.current.seek(d.seekTime) }],
      ['stop', () => engine.pause()],
    ]
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler)
      } catch {
        // Acción no soportada
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null)
        } catch {
          // ignorar
        }
      }
    }
  }, [engine])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.playbackState = playback.isPlaying ? 'playing' : current ? 'paused' : 'none'
  }, [playback.isPlaying, current])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
    const { duration, currentTime } = playback
    if (!isFinite(duration) || duration <= 0) return
    try {
      navigator.mediaSession.setPositionState({ duration, position: Math.min(currentTime, duration), playbackRate })
    } catch {
      // ignorar
    }
  }, [playback.duration, playbackRate, Math.floor(playback.currentTime / 5)]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Atajos de teclado ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (isEditableTarget(e.target)) return
      if (document.querySelector('dialog[open]:modal') && e.key === ' ') return
      if (!Q.currentItem(queueRef.current)) return
      const a = actionsRef.current
      switch (e.key) {
        case ' ':
        case 'k':
          if (e.target instanceof HTMLButtonElement && e.key === ' ') return
          e.preventDefault()
          a.togglePlay()
          break
        case 'ArrowLeft':
          e.preventDefault()
          if (e.shiftKey) a.previous()
          else a.seek(engine.currentTime - 10)
          break
        case 'ArrowRight':
          e.preventDefault()
          if (e.shiftKey) a.next()
          else a.seek(engine.currentTime + 10)
          break
        case 'ArrowUp':
          if (e.target instanceof HTMLInputElement) return
          e.preventDefault()
          setVolume(playbackRef.current.volume + 0.1)
          break
        case 'ArrowDown':
          if (e.target instanceof HTMLInputElement) return
          e.preventDefault()
          setVolume(playbackRef.current.volume - 0.1)
          break
        case 'm':
        case 'M':
          toggleMute()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [engine, setVolume, toggleMute])

  const { isPlaying, isLoading, duration, volume, muted, error } = playback
  const playbackInfo = useMemo<PlaybackInfo>(
    () => ({ isPlaying, isLoading, duration, volume, muted, error }),
    [isPlaying, isLoading, duration, volume, muted, error],
  )
  const time = useMemo<PlayerTime>(() => ({ currentTime: playback.currentTime, buffered: playback.buffered }), [playback.currentTime, playback.buffered])
  const pastStart = playback.currentTime > 3
  const analyser = useCallback(() => engine.analyser, [engine])
  const watchLevels = useCallback(() => engine.watchLevels(), [engine])
  const mediaElement = useCallback(() => engine.active, [engine])

  const value = useMemo<PlayerApi>(() => ({
    queue,
    current,
    currentSong,
    currentLocal,
    playback: playbackInfo,
    hasNext: Q.hasNext(queue),
    hasPrevious: Q.hasPrevious(queue) || pastStart,
    sleepTimer,
    ratings,
    castState,
    castSupported: engine.castSupported,
    resumeOffer,
    analyser,
    watchLevels,
    mediaElement,
    playSongs,
    playLocalTracks,
    playNextSongs,
    addSongsToQueue,
    startRadio,
    togglePlay,
    seek,
    setVolume,
    toggleMute,
    next,
    previous,
    toggleShuffle,
    cycleRepeat,
    jumpTo,
    removeAt,
    move,
    clearUpcoming,
    stop,
    setSleepTimer,
    setRating,
    isCurrentSong,
    isCurrentLocal,
    promptCast,
    playbackRate,
    setPlaybackRate,
    setAutoplayBlocked,
    silenceSaved,
    canProcessAudio: settings.processing,
    vocalReduction,
    setVocalReduction,
  }), [
    queue, current, currentSong, currentLocal, playbackInfo, pastStart, sleepTimer, ratings, castState, engine.castSupported,
    resumeOffer, analyser, watchLevels, mediaElement, playSongs, playLocalTracks, playNextSongs, addSongsToQueue, startRadio, togglePlay, seek, setVolume,
    toggleMute, next, previous, toggleShuffle, cycleRepeat, jumpTo, removeAt, move, clearUpcoming, stop, setSleepTimer,
    setRating, isCurrentSong, isCurrentLocal, promptCast, playbackRate, setPlaybackRate, setAutoplayBlocked, silenceSaved,
    settings.processing, vocalReduction, setVocalReduction,
  ])

  return (
    <PlayerContext.Provider value={value}>
      <PlayerTimeContext.Provider value={time}>{children}</PlayerTimeContext.Provider>
    </PlayerContext.Provider>
  )
}

export type { QueueItem, RepeatMode }
