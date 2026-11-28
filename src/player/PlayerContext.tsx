import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import { LikeStatus, LocalTrack, Song, getLocalStreamUrl, getRadio, getStreamUrl, prefetchSong } from '../services/api'
import * as Q from './queue'
import { QueueItem, QueueState, RepeatMode } from './queue'
import { clearPosition, getSavedPosition, isLongForm, savePosition } from './positions'

const STATE_KEY = 'yt-music-player-state'
const PERSIST_TIME_EVERY_MS = 5000

export type SleepTimer = { mode: 'off' } | { mode: 'time'; endsAt: number } | { mode: 'end' }

export interface PlaybackState {
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  volume: number
  muted: boolean
  error: string | null
}

interface PersistedState {
  queue: QueueState
  volume: number
  muted: boolean
  currentTime: number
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

function itemUrl(item: QueueItem): string {
  return item.kind === 'remote' ? getStreamUrl(item.song.videoId) : getLocalStreamUrl(item.playlist, item.track.filename)
}

export interface PlayerApi {
  queue: QueueState
  current: QueueItem | null
  currentSong: Song | null
  currentLocal: { playlist: string; track: LocalTrack } | null
  playback: PlaybackState
  hasNext: boolean
  hasPrevious: boolean
  sleepTimer: SleepTimer
  ratings: Record<string, LikeStatus>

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
}

const PlayerContext = createContext<PlayerApi | null>(null)

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('usePlayer debe usarse dentro de <PlayerProvider>')
  return ctx
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    // Los sliders (range) no capturan texto: dejamos que funcionen los atajos
    return !(tag === 'INPUT' && (target as HTMLInputElement).type === 'range')
  }
  return target.isContentEditable
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const persisted = useMemo(loadPersisted, [])

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const loadedUidRef = useRef<string | null>(null)
  const pendingSeekRef = useRef<number | null>(persisted?.currentTime ?? null)
  const lastPersistRef = useRef(0)
  const lastPositionSaveRef = useRef(0)

  const [queue, setQueueState] = useState<QueueState>(() => persisted?.queue ?? Q.EMPTY_QUEUE)
  const queueRef = useRef(queue)

  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    isPlaying: false,
    isLoading: false,
    currentTime: persisted?.currentTime ?? 0,
    duration: 0,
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

  const commit = useCallback((next: QueueState) => {
    queueRef.current = next
    setQueueState(next)
  }, [])

  // ---------- Persistencia ----------
  const persist = useCallback((currentTime?: number) => {
    const audio = audioRef.current
    const data: PersistedState = {
      queue: queueRef.current,
      volume: playbackRef.current.volume,
      muted: playbackRef.current.muted,
      currentTime: currentTime ?? audio?.currentTime ?? 0,
    }
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(data))
    } catch {
      // Cuota llena u otro error: ignorar
    }
  }, [])

  useEffect(() => {
    persist()
  }, [queue, playback.volume, playback.muted, persist])

  // ---------- Carga y reproducción ----------
  const safePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.play().catch((err: unknown) => {
      const name = err instanceof DOMException ? err.name : ''
      // AbortError: otra carga interrumpió esta (cambio rápido de canción). No es un error real.
      if (name === 'AbortError') return
      if (name === 'NotAllowedError') {
        // El navegador exige interacción del usuario: dejar en pausa sin error
        setPlayback((p) => ({ ...p, isPlaying: false, isLoading: false }))
        return
      }
      setPlayback((p) => ({ ...p, isLoading: false, isPlaying: false, error: 'Error al reproducir el audio' }))
    })
  }, [])

  const load = useCallback((item: QueueItem | null, autoplay: boolean, resumeAt?: number | null) => {
    const audio = audioRef.current
    if (!audio || !item) return
    loadedUidRef.current = item.uid
    const saved = item.kind === 'remote' ? getSavedPosition(item.song.videoId) : null
    pendingSeekRef.current = resumeAt ?? saved ?? null
    setPlayback((p) => ({ ...p, isLoading: true, error: null, currentTime: pendingSeekRef.current ?? 0, duration: 0 }))
    audio.src = itemUrl(item)
    if (autoplay) safePlay()
  }, [safePlay])

  const stop = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.pause()
    // No usar `src = ''`: dispara un evento `error` al intentar cargar la URL de la página
    audio.removeAttribute('src')
    audio.load()
    loadedUidRef.current = null
    setPlayback((p) => ({ ...p, isPlaying: false, isLoading: false, currentTime: 0, duration: 0, error: null }))
  }, [])

  const goTo = useCallback((next: QueueState | null, autoplay = true) => {
    if (!next) return
    commit(next)
    const item = Q.currentItem(next)
    if (!item) {
      stop()
      return
    }
    if (item.uid === loadedUidRef.current && audioRef.current) {
      audioRef.current.currentTime = 0
      if (autoplay) safePlay()
      return
    }
    load(item, autoplay)
  }, [commit, load, safePlay, stop])

  const goToRef = useRef(goTo)
  goToRef.current = goTo

  // ---------- Elemento de audio y eventos ----------
  useEffect(() => {
    const audio = new Audio()
    audio.preload = 'auto'
    audio.volume = playbackRef.current.volume
    audio.muted = playbackRef.current.muted
    audioRef.current = audio

    const onTime = () => {
      setPlayback((p) => ({ ...p, currentTime: audio.currentTime }))
      const now = Date.now()
      if (now - lastPersistRef.current > PERSIST_TIME_EVERY_MS) {
        lastPersistRef.current = now
        persist(audio.currentTime)
      }
      const cur = Q.currentItem(queueRef.current)
      if (cur?.kind === 'remote' && isLongForm(cur.song, audio.duration) && now - lastPositionSaveRef.current > PERSIST_TIME_EVERY_MS) {
        lastPositionSaveRef.current = now
        savePosition(cur.song.videoId, audio.currentTime, audio.duration)
      }
    }
    const onMeta = () => {
      const seekTo = pendingSeekRef.current
      pendingSeekRef.current = null
      if (seekTo && isFinite(audio.duration) && seekTo > 1 && seekTo < audio.duration - 5) {
        audio.currentTime = seekTo
      }
      setPlayback((p) => ({ ...p, duration: audio.duration }))
    }
    const onDuration = () => setPlayback((p) => ({ ...p, duration: audio.duration }))
    const onPlay = () => setPlayback((p) => ({ ...p, isPlaying: true, error: null }))
    const onPause = () => {
      setPlayback((p) => ({ ...p, isPlaying: false }))
      persist(audio.currentTime)
      const cur = Q.currentItem(queueRef.current)
      if (cur?.kind === 'remote' && isLongForm(cur.song, audio.duration)) {
        savePosition(cur.song.videoId, audio.currentTime, audio.duration)
      }
    }
    const onWaiting = () => setPlayback((p) => ({ ...p, isLoading: true }))
    const onReady = () => setPlayback((p) => ({ ...p, isLoading: false }))
    const onError = () => {
      // Sin src (parado) no es un error que mostrar
      if (!audio.getAttribute('src')) return
      setPlayback((p) => ({ ...p, isLoading: false, isPlaying: false, error: 'Error al reproducir el audio' }))
    }
    const onEnded = () => {
      const cur = Q.currentItem(queueRef.current)
      if (cur?.kind === 'remote') clearPosition(cur.song.videoId)
      if (sleepRef.current.mode === 'end') {
        setSleepTimerState({ mode: 'off' })
        setPlayback((p) => ({ ...p, isPlaying: false }))
        return
      }
      const next = Q.next(queueRef.current, true)
      if (!next) {
        setPlayback((p) => ({ ...p, isPlaying: false, currentTime: 0 }))
        return
      }
      goToRef.current(next, true)
    }

    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onDuration)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('waiting', onWaiting)
    audio.addEventListener('canplay', onReady)
    audio.addEventListener('playing', onReady)
    audio.addEventListener('error', onError)
    audio.addEventListener('ended', onEnded)

    return () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onDuration)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('waiting', onWaiting)
      audio.removeEventListener('canplay', onReady)
      audio.removeEventListener('playing', onReady)
      audio.removeEventListener('error', onError)
      audio.removeEventListener('ended', onEnded)
      audioRef.current = null
    }
  }, [persist])

  // ---------- Acciones públicas ----------
  const playSongs = useCallback((songs: Song[], index: number) => {
    const playable = songs.filter((s) => s.videoId)
    if (playable.length === 0) return
    const target = songs[index]
    const start = target ? Math.max(0, playable.findIndex((s) => s.videoId === target.videoId)) : 0
    goTo(Q.setQueue(queueRef.current, playable.map(Q.remoteItem), start))
  }, [goTo])

  const playLocalTracks = useCallback((playlist: string, tracks: LocalTrack[], index: number) => {
    if (tracks.length === 0) return
    const cur = Q.currentItem(queueRef.current)
    const target = tracks[index]
    if (cur?.kind === 'local' && cur.playlist === playlist && target && cur.track.filename === target.filename && loadedUidRef.current === cur.uid) {
      // Pulsar la pista que ya suena: pausa/reanuda
      const audio = audioRef.current
      if (audio) {
        if (audio.paused) safePlay()
        else audio.pause()
      }
      return
    }
    goTo(Q.setQueue(queueRef.current, tracks.map((t) => Q.localItem(playlist, t)), index))
  }, [goTo, safePlay])

  const playNextSongs = useCallback((songs: Song[]) => {
    const wasEmpty = queueRef.current.items.length === 0
    const next = Q.playNext(queueRef.current, songs.filter((s) => s.videoId).map(Q.remoteItem))
    if (wasEmpty) goTo(next)
    else commit(next)
  }, [commit, goTo])

  const addSongsToQueue = useCallback((songs: Song[]) => {
    const wasEmpty = queueRef.current.items.length === 0
    const next = Q.addToQueue(queueRef.current, songs.filter((s) => s.videoId).map(Q.remoteItem))
    if (wasEmpty) goTo(next)
    else commit(next)
  }, [commit, goTo])

  const startRadio = useCallback(async (song: Song) => {
    const tracks = await getRadio(song.videoId)
    const list = tracks.some((t) => t.videoId === song.videoId) ? tracks : [song, ...tracks]
    const idx = list.findIndex((t) => t.videoId === song.videoId)
    const cur = Q.currentItem(queueRef.current)
    const alreadyPlaying = cur?.kind === 'remote' && cur.song.videoId === song.videoId && loadedUidRef.current === cur.uid
    if (alreadyPlaying && cur) {
      // Mantener la canción actual sonando y colocar la radio detrás
      const rest = list.filter((t) => t.videoId !== song.videoId).map(Q.remoteItem)
      commit({ ...queueRef.current, items: [cur, ...rest], original: queueRef.current.shuffle ? [cur, ...rest] : null, pos: 0 })
      return
    }
    goTo(Q.setQueue(queueRef.current, list.map(Q.remoteItem), Math.max(idx, 0)))
  }, [commit, goTo])

  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    const cur = Q.currentItem(queueRef.current)
    if (!cur) return
    if (loadedUidRef.current !== cur.uid) {
      // Primera reproducción tras recargar la página: cargar y reanudar donde se quedó
      load(cur, true, pendingSeekRef.current ?? playbackRef.current.currentTime)
      return
    }
    if (audio.paused) safePlay()
    else audio.pause()
  }, [load, safePlay])

  const seek = useCallback((time: number) => {
    const audio = audioRef.current
    if (!audio || !isFinite(time)) return
    if (loadedUidRef.current === null) {
      pendingSeekRef.current = time
      setPlayback((p) => ({ ...p, currentTime: time }))
      return
    }
    const max = isFinite(audio.duration) ? audio.duration : time
    audio.currentTime = Math.max(0, Math.min(time, max))
    setPlayback((p) => ({ ...p, currentTime: audio.currentTime }))
  }, [])

  const setVolume = useCallback((volume: number) => {
    const v = Math.max(0, Math.min(1, volume))
    if (audioRef.current) {
      audioRef.current.volume = v
      audioRef.current.muted = false
    }
    setPlayback((p) => ({ ...p, volume: v, muted: false }))
  }, [])

  const toggleMute = useCallback(() => {
    const muted = !playbackRef.current.muted
    if (audioRef.current) audioRef.current.muted = muted
    setPlayback((p) => ({ ...p, muted }))
  }, [])

  const next = useCallback(() => {
    goTo(Q.next(queueRef.current, false))
  }, [goTo])

  const previous = useCallback(() => {
    const audio = audioRef.current
    if (audio && loadedUidRef.current && audio.currentTime > 3) {
      audio.currentTime = 0
      return
    }
    goTo(Q.previous(queueRef.current))
  }, [goTo])

  const toggleShuffle = useCallback(() => commit(Q.toggleShuffle(queueRef.current)), [commit])
  const cycleRepeat = useCallback(() => commit(Q.cycleRepeat(queueRef.current)), [commit])
  const jumpTo = useCallback((pos: number) => goTo(Q.jumpTo(queueRef.current, pos)), [goTo])

  const removeAt = useCallback((pos: number) => {
    const state = queueRef.current
    const removingCurrent = pos === state.pos
    const next = Q.removeAt(state, pos)
    if (removingCurrent) {
      const wasPlaying = playbackRef.current.isPlaying
      goTo(next, wasPlaying)
    } else {
      commit(next)
    }
  }, [commit, goTo])

  const move = useCallback((from: number, to: number) => commit(Q.move(queueRef.current, from, to)), [commit])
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
      audioRef.current?.pause()
      setSleepTimerState({ mode: 'off' })
    }, ms)
    return () => window.clearTimeout(id)
  }, [sleepTimer])

  const setRating = useCallback((videoId: string, rating: LikeStatus) => {
    setRatings((r) => ({ ...r, [videoId]: rating }))
  }, [])

  // ---------- Prefetch de la siguiente canción ----------
  // Cuando empieza a sonar una canción, pedimos al servidor que prepare la siguiente
  // (según el orden actual, respetando aleatorio/repetir) para evitar la espera de YouTube.
  const prefetchedForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!playback.isPlaying) return
    const cur = Q.currentItem(queue)
    if (!cur || prefetchedForRef.current === `${cur.uid}:${queue.items.length}:${queue.pos}`) return
    prefetchedForRef.current = `${cur.uid}:${queue.items.length}:${queue.pos}`
    const upcoming = Q.peekNext(queue)
    if (upcoming && upcoming.kind === 'remote' && upcoming.uid !== cur.uid) {
      prefetchSong(upcoming.song.videoId)
    }
  }, [playback.isPlaying, queue])

  // ---------- Derivados ----------
  const current = Q.currentItem(queue)
  const currentSong = current?.kind === 'remote' ? current.song : null
  const currentLocal = current?.kind === 'local' ? { playlist: current.playlist, track: current.track } : null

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
    const artwork = current.kind === 'remote' && current.song.thumbnail
      ? [{ src: current.song.thumbnail, sizes: '512x512', type: 'image/jpeg' }]
      : []
    ms.metadata = new MediaMetadata({
      title: Q.itemTitle(current),
      artist: Q.itemSubtitle(current),
      album: current.kind === 'remote' ? current.song.album?.name ?? '' : current.playlist,
      artwork,
    })
  }, [current])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => actionsRef.current.togglePlay()],
      ['pause', () => audioRef.current?.pause()],
      ['previoustrack', () => actionsRef.current.previous()],
      ['nexttrack', () => actionsRef.current.next()],
      ['seekbackward', (d) => actionsRef.current.seek((audioRef.current?.currentTime ?? 0) - (d.seekOffset ?? 10))],
      ['seekforward', (d) => actionsRef.current.seek((audioRef.current?.currentTime ?? 0) + (d.seekOffset ?? 10))],
      ['seekto', (d) => { if (d.seekTime !== undefined) actionsRef.current.seek(d.seekTime) }],
      ['stop', () => audioRef.current?.pause()],
    ]
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler)
      } catch {
        // Acción no soportada por este navegador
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
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.playbackState = playback.isPlaying ? 'playing' : current ? 'paused' : 'none'
  }, [playback.isPlaying, current])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
    const { duration, currentTime } = playback
    if (!isFinite(duration) || duration <= 0) return
    try {
      navigator.mediaSession.setPositionState({ duration, position: Math.min(currentTime, duration), playbackRate: 1 })
    } catch {
      // ignorar
    }
    // Actualizar cada ~5s es suficiente; el SO interpola
  }, [playback.duration, Math.floor(playback.currentTime / 5)]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Atajos de teclado ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (isEditableTarget(e.target)) return
      if (!Q.currentItem(queueRef.current)) return
      const audio = audioRef.current
      const a = actionsRef.current
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault()
          a.togglePlay()
          break
        case 'ArrowLeft':
          e.preventDefault()
          if (e.shiftKey) a.previous()
          else a.seek((audio?.currentTime ?? 0) - 10)
          break
        case 'ArrowRight':
          e.preventDefault()
          if (e.shiftKey) a.next()
          else a.seek((audio?.currentTime ?? 0) + 10)
          break
        case 'ArrowUp':
          e.preventDefault()
          setVolume(playbackRef.current.volume + 0.1)
          break
        case 'ArrowDown':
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
  }, [setVolume, toggleMute])

  const value: PlayerApi = {
    queue,
    current,
    currentSong,
    currentLocal,
    playback,
    hasNext: Q.hasNext(queue),
    hasPrevious: Q.hasPrevious(queue) || playback.currentTime > 3,
    sleepTimer,
    ratings,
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
  }

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}

export type { QueueItem, RepeatMode }
