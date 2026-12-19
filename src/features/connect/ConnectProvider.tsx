import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../../context/AppContext'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import * as Q from '../../player/queue'
import { QueueItem } from '../../player/queue'
import { Song, formatTime, getApiToken } from '../../services/api'
import i18n from '../../i18n'
import {
  ConnectClient, ConnectCommandArgs, ConnectCommandName, ConnectDevice, ConnectState, ConnectStatus, ConnectTrack,
  DeviceIdentity, IncomingCommand, detectDeviceKind, detectPlatform, getSavedDeviceName, resolveDeviceIdentity, saveDeviceName,
} from '../../services/connect'
import { toast } from '../../ui/toast'
import { compareVersions } from '../../native/updater'

const MAX_QUEUE = 200
const STATE_THROTTLE_MS = 500
const STATE_HEARTBEAT_MS = 15_000

export interface ConnectApi {
  /** El servidor admite Connect y hay identidad de dispositivo */
  enabled: boolean
  status: ConnectStatus
  selfId: string | null
  /** Nombre con el que se anuncia este dispositivo */
  deviceName: string
  defaultName: string
  setDeviceName: (name: string) => void
  /** Todos los dispositivos conectados (incluido este) */
  devices: ConnectDevice[]
  /** Otros dispositivos */
  others: ConnectDevice[]
  /** Dispositivo que se está controlando (null = este) */
  activeTarget: string | null
  remote: ConnectDevice | null
  /** Hora local a la que llegó el último estado de cada dispositivo (para interpolar la posición) */
  receivedAt: (deviceId: string) => number
  selectTarget: (id: string | null) => void
  sendCommand: (target: string, command: ConnectCommandName, args?: ConnectCommandArgs) => boolean
  /** Mover la reproducción a `targetId` (o traerla a este dispositivo si es selfId) */
  transfer: (targetId: string) => void
}

const ConnectContext = createContext<ConnectApi | null>(null)

const DISABLED: ConnectApi = {
  enabled: false,
  status: 'idle',
  selfId: null,
  deviceName: '',
  defaultName: '',
  setDeviceName: () => undefined,
  devices: [],
  others: [],
  activeTarget: null,
  remote: null,
  receivedAt: () => 0,
  selectTarget: () => undefined,
  sendCommand: () => false,
  transfer: () => undefined,
}

export function useConnect(): ConnectApi {
  return useContext(ConnectContext) ?? DISABLED
}

// ---------- Conversión entre cola y pistas del contrato ----------

function songToTrack(s: Song): ConnectTrack {
  const t: ConnectTrack = { videoId: s.videoId, title: s.title, artist: s.artist }
  if (s.album?.name) t.album = s.album.name
  if (s.thumbnail) t.thumbnail = s.thumbnail
  if (s.durationSeconds) t.duration = s.durationSeconds
  return t
}

function itemToTrack(item: QueueItem): ConnectTrack {
  if (item.kind === 'remote') return songToTrack(item.song)
  const tr = item.track
  const t: ConnectTrack = {
    // Las pistas descargadas por la app conocen su videoId y se pueden reproducir en otro dispositivo
    videoId: tr.videoId || `local:${item.playlist}/${tr.filename}`,
    title: tr.tagTitle || tr.title,
    artist: tr.artist || item.playlist,
  }
  if (tr.album) t.album = tr.album
  if (tr.durationSeconds) t.duration = tr.durationSeconds
  return t
}

export function isPlayableTrack(t: ConnectTrack | null | undefined): t is ConnectTrack {
  return !!t?.videoId && !t.videoId.startsWith('local:')
}

export function trackToSong(t: ConnectTrack): Song {
  const d = typeof t.duration === 'number' && isFinite(t.duration) ? Math.round(t.duration) : 0
  return {
    videoId: t.videoId,
    title: t.title || '',
    artist: t.artist || '',
    thumbnail: t.thumbnail ?? null,
    duration: d ? formatTime(d) : null,
    durationSeconds: d,
    album: t.album ? { name: t.album, id: null } : null,
  }
}

/** Posición estimada de un dispositivo remoto: la última recibida más el tiempo transcurrido si suena. */
export function estimatePosition(state: ConnectState, receivedAt: number, now = Date.now()): number {
  const base = state.position || 0
  if (state.paused || !receivedAt) return base
  const p = base + (now - receivedAt) / 1000
  return state.duration > 0 ? Math.min(p, state.duration) : p
}

function useDefaultName(): string {
  const { t } = useTranslation('connect')
  return useMemo(() => {
    const { browser, os } = detectPlatform()
    const b = browser || t('platform.browser')
    const o = os || t('platform.device')
    return t('defaultName', { browser: b, os: o })
  }, [t])
}

export function ConnectProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation('connect')
  const app = useApp()
  const player = usePlayer()
  const supported = app.hasFeature('connect') && typeof WebSocket !== 'undefined'
  const lastErrorRef = useRef<string | null>(null)
  const serverVersionRef = useRef(app.health?.version)
  serverVersionRef.current = app.health?.version

  const defaultName = useDefaultName()
  const [savedName, setSavedName] = useState<string | null>(() => getSavedDeviceName())
  const [identity, setIdentity] = useState<DeviceIdentity | null>(null)
  const [status, setStatus] = useState<ConnectStatus>('idle')
  const [devices, setDevices] = useState<ConnectDevice[]>([])
  const [activeTarget, setActiveTarget] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')

  const clientRef = useRef<ConnectClient | null>(null)
  const playerRef = useRef(player)
  playerRef.current = player
  const time = usePlayerTime()
  const timeRef = useRef(time)
  timeRef.current = time
  const devicesRef = useRef(devices)
  devicesRef.current = devices
  const activeRef = useRef(activeTarget)
  activeRef.current = activeTarget
  const receivedRef = useRef(new Map<string, { updated: number; at: number }>())
  /** Posición a aplicar cuando cargue la pista recibida por play_tracks/transfer */
  const pendingSeekRef = useRef<{ videoId: string; position: number; play: boolean } | null>(null)
  const wasOpenRef = useRef(false)
  const sentNameRef = useRef<string | null>(null)

  const baseName = savedName || defaultName
  const deviceName = identity && identity.ordinal > 1 ? `${baseName} (${identity.ordinal})` : baseName
  const nameRef = useRef(deviceName)
  nameRef.current = deviceName

  useEffect(() => {
    if (!supported) return
    let alive = true
    resolveDeviceIdentity().then((id) => { if (alive) setIdentity(id) }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [supported])

  // ---------- Estado local → servidor ----------
  const buildState = useCallback((): ConnectState => {
    const p = playerRef.current
    const q = p.queue
    const cur = Q.currentItem(q)
    // Ventana de la cola alrededor de la canción actual; solo pistas reproducibles en otro dispositivo
    const playable: Array<{ track: ConnectTrack; pos: number }> = []
    q.items.forEach((it, pos) => {
      const tr = itemToTrack(it)
      if (isPlayableTrack(tr)) playable.push({ track: tr, pos })
    })
    let curIdx = playable.findIndex((x) => x.pos === q.pos)
    const start = curIdx >= 0 ? Math.max(0, Math.min(curIdx - 50, playable.length - MAX_QUEUE)) : 0
    const windowed = playable.slice(start, start + MAX_QUEUE)
    curIdx = curIdx >= 0 ? curIdx - start : -1
    return {
      track: cur ? itemToTrack(cur) : null,
      position: Math.max(0, Math.round((timeRef.current.currentTime || 0) * 10) / 10),
      duration: isFinite(p.playback.duration) ? Math.round(p.playback.duration || 0) : 0,
      paused: !p.playback.isPlaying,
      volume: p.playback.muted ? 0 : p.playback.volume,
      queue: windowed.map((x) => x.track),
      index: curIdx,
      updated_at: Date.now(),
    }
  }, [])

  const lastSentRef = useRef(0)
  const trailingRef = useRef<number | null>(null)
  const pushState = useCallback((immediate = false) => {
    const c = clientRef.current
    if (!c) return
    const send = () => {
      trailingRef.current = null
      lastSentRef.current = Date.now()
      c.sendState(buildState())
    }
    const wait = STATE_THROTTLE_MS - (Date.now() - lastSentRef.current)
    if (immediate || wait <= 0) {
      if (trailingRef.current !== null) window.clearTimeout(trailingRef.current)
      send()
    } else if (trailingRef.current === null) {
      trailingRef.current = window.setTimeout(send, wait)
    }
  }, [buildState])

  // ---------- Comandos recibidos ----------
  const playState = useCallback((st: ConnectState | null | undefined): boolean => {
    if (!st) return false
    const p = playerRef.current
    let tracks = (st.queue ?? []).filter(isPlayableTrack)
    let index = st.index ?? -1
    if (index < 0 || index >= tracks.length || tracks[index]?.videoId !== st.track?.videoId) {
      if (!isPlayableTrack(st.track)) return false
      const found = tracks.findIndex((x) => x.videoId === st.track?.videoId)
      if (found >= 0) index = found
      else {
        tracks = [st.track]
        index = 0
      }
    }
    if (!tracks.length) return false
    const target = tracks[index]
    pendingSeekRef.current = { videoId: target.videoId, position: st.position || 0, play: true }
    p.playSongs(tracks.map(trackToSong), index)
    return true
  }, [])

  const handleCommand = useCallback((cmd: IncomingCommand) => {
    const p = playerRef.current
    const a = cmd.args ?? {}
    switch (cmd.command) {
      case 'play':
        if (!p.playback.isPlaying) p.togglePlay()
        break
      case 'pause':
        if (p.playback.isPlaying) p.togglePlay()
        break
      case 'toggle':
        p.togglePlay()
        break
      case 'next':
        p.next()
        break
      case 'prev':
        p.previous()
        break
      case 'seek':
        if (typeof a.position === 'number') p.seek(a.position)
        break
      case 'volume':
        if (typeof a.volume === 'number') p.setVolume(a.volume)
        break
      case 'play_tracks': {
        const tracks = (a.tracks ?? []).filter(isPlayableTrack)
        if (!tracks.length) break
        const index = Math.max(0, Math.min(tracks.length - 1, a.index ?? 0))
        pendingSeekRef.current = { videoId: tracks[index].videoId, position: a.position ?? 0, play: true }
        p.playSongs(tracks.map(trackToSong), index)
        break
      }
      case 'transfer': {
        const from = devicesRef.current.find((d) => d.id === cmd.from)
        const st = a.state ?? from?.state
        if (playState(st)) {
          if (activeRef.current === cmd.from) setActiveTarget(null)
          toast(t('toast.transferredHere', { name: from?.name ?? t('anotherDevice') }), 'success')
        } else {
          toast(t('toast.nothingToTransfer'), 'info')
        }
        break
      }
    }
    // Responder con el estado nuevo cuanto antes
    window.setTimeout(() => pushState(true), 150)
  }, [playState, pushState, t])

  const handleCommandRef = useRef(handleCommand)
  handleCommandRef.current = handleCommand

  // Aplicar la posición pendiente cuando la pista recibida ya tiene duración
  useEffect(() => {
    const pend = pendingSeekRef.current
    if (!pend) return
    const song = player.currentSong
    if (!song || song.videoId !== pend.videoId || !(player.playback.duration > 0)) return
    pendingSeekRef.current = null
    if (pend.position > 1 && pend.position < player.playback.duration - 2) player.seek(pend.position)
    // Sin gesto del usuario el navegador puede bloquear la reproducción automática
    window.setTimeout(() => {
      const p = playerRef.current
      if (pend.play && !p.playback.isPlaying && p.currentSong?.videoId === pend.videoId) {
        toast(t('toast.tapToPlay'), 'info', { action: { label: t('actions.play'), onClick: () => playerRef.current.togglePlay() } })
      }
    }, 2000)
  }, [player.currentSong, player.playback.duration]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Conexión ----------
  useEffect(() => {
    if (!supported || !identity) return
    const client = new ConnectClient({
      authInMessage: () => compareVersions(serverVersionRef.current ?? '0', '1.4.23') >= 0,
      device: () => {
        sentNameRef.current = nameRef.current
        return { id: identity.id, name: nameRef.current, kind: detectDeviceKind() }
      },
      onDevices: (list) => {
        // Lista con dispositivos = el servidor nos ha aceptado: un error nuevo se volverá a avisar
        if (list.length) lastErrorRef.current = null
        const now = Date.now()
        const rec = receivedRef.current
        for (const d of list) {
          const u = d.state?.updated_at ?? 0
          const prev = rec.get(d.id)
          if (!prev || prev.updated !== u) rec.set(d.id, { updated: u, at: now })
        }
        setDevices(list)
      },
      onCommand: (c) => handleCommandRef.current(c),
      // Un mismo error (p. ej. al reconectar una y otra vez) se avisa una sola vez hasta volver a conectar
      onError: (detail) => {
        // Sin token (o uno que no vale): el mismo mensaje claro que en el resto de la app
        const msg = detail && /api key/i.test(detail)
          ? i18n.t(getApiToken() ? 'common:errors.unauthorized' : 'common:errors.tokenMissing')
          : detail || t('toast.error')
        if (lastErrorRef.current === msg) return
        lastErrorRef.current = msg
        toast(msg, 'error')
      },
      onStatus: (s) => {
        setStatus(s)
        if (s === 'open') {
          if (wasOpenRef.current) setAnnounce(t('status.reconnected'))
          wasOpenRef.current = true
        } else if ((s === 'reconnecting' || s === 'offline') && wasOpenRef.current) {
          setAnnounce(t(s === 'offline' ? 'status.offline' : 'status.reconnecting'))
        }
      },
    })
    clientRef.current = client
    client.start()
    return () => {
      client.stop()
      clientRef.current = null
      setDevices([])
      setActiveTarget(null)
    }
    // Con otro usuario (p. ej. al poner el token) se vuelve a conectar al momento, sin esperar al reintento
  }, [supported, identity, app.backendUrl, app.me?.id, t])

  // Reanunciar el dispositivo con el nombre nuevo (el nombre viaja en el `hello`)
  useEffect(() => {
    const c = clientRef.current
    if (c && sentNameRef.current !== null && sentNameRef.current !== deviceName) c.restart()
  }, [deviceName])

  // Enviar el estado en cada cambio relevante (pista, pausa, cola, volumen) y en saltos de posición
  const cur = player.current
  const lastTimeRef = useRef({ t: 0, at: 0 })
  useEffect(() => {
    if (status === 'open') pushState(true)
  }, [status, cur?.uid, player.playback.isPlaying, player.queue, player.playback.volume, player.playback.muted, player.playback.duration > 0, pushState]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const now = Date.now()
    const ct = time.currentTime
    const prev = lastTimeRef.current
    const expected = prev.t + (player.playback.isPlaying ? (now - prev.at) / 1000 : 0)
    lastTimeRef.current = { t: ct, at: now }
    if (status === 'open' && Math.abs(ct - expected) > 2) pushState()
  }, [time.currentTime]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (status !== 'open' || !player.playback.isPlaying) return
    const id = window.setInterval(() => pushState(), STATE_HEARTBEAT_MS)
    return () => window.clearInterval(id)
  }, [status, player.playback.isPlaying, pushState])

  // Si el dispositivo controlado desaparece, volver a este
  useEffect(() => {
    if (activeTarget && status === 'open' && !devices.some((d) => d.id === activeTarget)) {
      setActiveTarget(null)
      toast(t('toast.targetGone'), 'info')
    }
  }, [devices, activeTarget, status, t])

  // ---------- Acciones ----------
  const sendCommand = useCallback((target: string, command: ConnectCommandName, args: ConnectCommandArgs = {}) => {
    const ok = clientRef.current?.sendCommand(target, command, args) ?? false
    if (!ok) toast(t('toast.notConnected'), 'error')
    return ok
  }, [t])

  const selfId = identity?.id ?? null

  const transfer = useCallback((targetId: string) => {
    const p = playerRef.current
    if (targetId === selfId) {
      // Traer aquí lo que suena en el dispositivo controlado
      const from = devicesRef.current.find((d) => d.id === activeRef.current)
      if (from && playState(from.state)) {
        sendCommand(from.id, 'pause')
        toast(t('toast.transferredHere', { name: from.name }), 'success')
      }
      setActiveTarget(null)
      return
    }
    const target = devicesRef.current.find((d) => d.id === targetId)
    if (!target) return
    if (!p.current) {
      setActiveTarget(targetId)
      return
    }
    const state = buildState()
    clientRef.current?.sendState(state)
    if (!sendCommand(targetId, 'transfer', { state })) return
    if (p.playback.isPlaying) p.togglePlay()
    setActiveTarget(targetId)
    toast(t('toast.transferredTo', { name: target.name }), 'success')
  }, [selfId, buildState, playState, sendCommand, t])

  const others = useMemo(() => devices.filter((d) => d.id !== selfId), [devices, selfId])
  const remote = activeTarget ? devices.find((d) => d.id === activeTarget) ?? null : null

  const value = useMemo<ConnectApi>(() => ({
    enabled: supported && !!identity,
    status,
    selfId,
    deviceName,
    defaultName,
    setDeviceName: (name: string) => {
      saveDeviceName(name)
      setSavedName(getSavedDeviceName())
    },
    devices,
    others,
    activeTarget,
    remote,
    receivedAt: (id: string) => receivedRef.current.get(id)?.at ?? 0,
    selectTarget: setActiveTarget,
    sendCommand,
    transfer,
  }), [supported, identity, status, selfId, deviceName, defaultName, devices, others, activeTarget, remote, sendCommand, transfer])

  return (
    <ConnectContext.Provider value={value}>
      {children}
      <div className="sr-only" role="status" aria-live="polite">{announce}</div>
    </ConnectContext.Provider>
  )
}
