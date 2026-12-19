import { getApiToken, getBackendUrl } from './api'

/**
 * Cliente de Connect (contrato v1.3.0, §1): WebSocket `GET /api/ws`. Desde el servidor 1.4.23 el
 * token va en el primer mensaje (`{type: "auth", token}`) y no en la URL (acabaría en los logs de
 * los proxies); con servidores anteriores, `?api_key=TOKEN`.
 *
 * - Reconexión con espera exponencial y jitter (1 s → 30 s), reiniciada al conectar.
 * - Latido `ping` cada 25 s; si no llega `pong` en 10 s se da la conexión por muerta.
 * - Sin red (`navigator.onLine === false`) no se reintenta: se espera al evento `online`.
 * - Al volver a la pestaña o recuperar la red se reconecta al momento.
 */

export type DeviceKind = 'web' | 'android' | 'pwa'

export interface ConnectTrack {
  videoId: string
  title: string
  artist: string
  album?: string
  thumbnail?: string
  /** Segundos */
  duration?: number
}

export interface ConnectState {
  track: ConnectTrack | null
  position: number
  duration: number
  paused: boolean
  volume: number
  queue: ConnectTrack[]
  index: number
  /** ms epoch del reloj del dispositivo que lo envía */
  updated_at: number
}

export interface ConnectDevice {
  id: string
  name: string
  kind: DeviceKind
  connected_at: string | number
  state: ConnectState | null
}

export type ConnectCommandName = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'volume' | 'play_tracks' | 'transfer'

export interface ConnectCommandArgs {
  position?: number
  volume?: number
  tracks?: ConnectTrack[]
  index?: number
  /** Extensión compatible: en `transfer` el origen adjunta su estado más reciente. */
  state?: ConnectState
  [k: string]: unknown
}

export interface IncomingCommand {
  from: string
  command: ConnectCommandName
  args: ConnectCommandArgs
}

export interface DeviceInfo {
  id: string
  name: string
  kind: DeviceKind
}

export type ConnectStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'offline'

type ServerMessage =
  | { type: 'devices'; devices: ConnectDevice[] }
  | { type: 'command'; from: string; command: ConnectCommandName; args?: ConnectCommandArgs }
  | { type: 'error'; detail: string }
  | { type: 'pong' }

export interface ConnectClientOptions {
  /** Servidor 1.4.23+: el token va en el primer mensaje en vez de en la URL */
  authInMessage?: () => boolean
  device: () => DeviceInfo
  onDevices: (devices: ConnectDevice[]) => void
  onCommand: (cmd: IncomingCommand) => void
  onError: (detail: string) => void
  onStatus: (status: ConnectStatus) => void
}

const PING_EVERY_MS = 25_000
const PONG_TIMEOUT_MS = 10_000
const BACKOFF_BASE_MS = 1_000
const BACKOFF_MAX_MS = 30_000

export function connectWsUrl(tokenInUrl = false): string {
  const base = getBackendUrl().replace(/\/+$/, '').replace(/^http(s?):\/\//i, (_m, s: string) => `ws${s}://`)
  const token = tokenInUrl ? getApiToken() : ''
  return `${base}/api/ws${token ? `?api_key=${encodeURIComponent(token)}` : ''}`
}

export class ConnectClient {
  private ws: WebSocket | null = null
  private attempts = 0
  private retryTimer: number | null = null
  private pingTimer: number | null = null
  private pongTimer: number | null = null
  private running = false
  private status: ConnectStatus = 'idle'
  private lastState: ConnectState | null = null

  constructor(private opts: ConnectClientOptions) {}

  start(): void {
    if (this.running) return
    this.running = true
    window.addEventListener('online', this.onOnline)
    window.addEventListener('offline', this.onOffline)
    document.addEventListener('visibilitychange', this.onVisible)
    this.open()
  }

  stop(): void {
    this.running = false
    window.removeEventListener('online', this.onOnline)
    window.removeEventListener('offline', this.onOffline)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.clearTimers()
    const ws = this.ws
    this.ws = null
    if (ws) {
      ws.onclose = null
      ws.close(1000)
    }
    this.setStatus('idle')
  }

  /** Cierra y vuelve a abrir (p. ej. al cambiar el nombre: el `hello` va al conectar). */
  restart(): void {
    this.stop()
    this.start()
  }

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  sendState(state: ConnectState): void {
    this.lastState = state
    this.send({ type: 'state', state })
  }

  sendCommand(target: string, command: ConnectCommandName, args: ConnectCommandArgs = {}): boolean {
    return this.send({ type: 'command', target, command, args })
  }

  private send(msg: unknown): boolean {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    try {
      ws.send(JSON.stringify(msg))
      return true
    } catch {
      return false
    }
  }

  private setStatus(s: ConnectStatus): void {
    if (this.status === s) return
    this.status = s
    this.opts.onStatus(s)
  }

  private open(): void {
    if (!this.running) return
    this.clearTimers()
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('offline')
      return
    }
    this.setStatus(this.attempts === 0 ? 'connecting' : 'reconnecting')
    let ws: WebSocket
    try {
      ws = new WebSocket(connectWsUrl(!this.opts.authInMessage?.()))
    } catch {
      this.scheduleRetry()
      return
    }
    this.ws = ws
    ws.onopen = () => {
      if (this.ws !== ws) return
      this.attempts = 0
      const token = getApiToken()
      if (this.opts.authInMessage?.() && token) ws.send(JSON.stringify({ type: 'auth', token }))
      ws.send(JSON.stringify({ type: 'hello', device: this.opts.device() }))
      // Reenviar el último estado conocido para que los demás nos vean al momento
      if (this.lastState) ws.send(JSON.stringify({ type: 'state', state: this.lastState }))
      this.setStatus('open')
      this.startPing()
    }
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return
      let msg: ServerMessage
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '') as ServerMessage
      } catch {
        return
      }
      this.onMessage(msg)
    }
    ws.onerror = () => {
      // onclose llega después; la reconexión se gestiona allí
    }
    ws.onclose = (ev) => {
      if (this.ws !== ws) return
      this.ws = null
      this.clearTimers()
      this.opts.onDevices([])
      // 4401: token que falta o no vale. Reintentar cada segundo no lo arregla: se espera lo máximo
      // (al cambiar el token se vuelve a conectar al momento)
      if (ev.code === 4401) this.attempts = Math.max(this.attempts, 10)
      this.scheduleRetry()
    }
  }

  private onMessage(msg: ServerMessage): void {
    this.clearPongTimeout()
    switch (msg.type) {
      case 'devices':
        this.opts.onDevices(Array.isArray(msg.devices) ? msg.devices : [])
        break
      case 'command':
        this.opts.onCommand({ from: msg.from, command: msg.command, args: msg.args ?? {} })
        break
      case 'error':
        this.opts.onError(msg.detail)
        break
      case 'pong':
        break
    }
  }

  private scheduleRetry(): void {
    if (!this.running) return
    if (navigator.onLine === false) {
      this.setStatus('offline')
      return
    }
    this.setStatus('reconnecting')
    const exp = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** this.attempts)
    // Jitter "igual": entre la mitad y el total, para que los dispositivos no reconecten a la vez
    const delay = exp / 2 + Math.random() * (exp / 2)
    this.attempts = Math.min(this.attempts + 1, 10)
    this.retryTimer = window.setTimeout(() => this.open(), delay)
  }

  private startPing(): void {
    this.pingTimer = window.setInterval(() => {
      if (!this.send({ type: 'ping' })) return
      this.clearPongTimeout()
      this.pongTimer = window.setTimeout(() => {
        // Sin respuesta: conexión zombi (p. ej. tras suspender el equipo)
        this.ws?.close()
      }, PONG_TIMEOUT_MS)
    }, PING_EVERY_MS)
  }

  private clearPongTimeout(): void {
    if (this.pongTimer !== null) window.clearTimeout(this.pongTimer)
    this.pongTimer = null
  }

  private clearTimers(): void {
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer)
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer)
    this.retryTimer = null
    this.pingTimer = null
    this.clearPongTimeout()
  }

  private reconnectNow(): void {
    if (!this.running || this.ws) return
    this.attempts = 0
    this.open()
  }

  private onOnline = () => this.reconnectNow()
  private onOffline = () => {
    this.ws?.close()
    this.setStatus('offline')
  }
  private onVisible = () => {
    if (document.visibilityState === 'visible') this.reconnectNow()
  }
}

// ================= Identidad del dispositivo =================

const DEVICE_ID_KEY = 'yt-connect-device-id'
const TAB_ID_KEY = 'yt-connect-tab-id'
export const DEVICE_NAME_KEY = 'yt-connect-device-name'
const LOCK_PREFIX = 'yt-connect-device-'

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`
}

function storageGet(s: Storage | undefined, k: string): string | null {
  try {
    return s?.getItem(k) ?? null
  } catch {
    return null
  }
}
function storageSet(s: Storage | undefined, k: string, v: string): void {
  try {
    s?.setItem(k, v)
  } catch {
    // ignorar
  }
}

export function stableDeviceId(): string {
  let id = storageGet(localStorage, DEVICE_ID_KEY)
  if (!id) {
    id = uuid()
    storageSet(localStorage, DEVICE_ID_KEY, id)
  }
  return id
}

export function getSavedDeviceName(): string | null {
  const v = storageGet(localStorage, DEVICE_NAME_KEY)
  return v && v.trim() ? v.trim() : null
}

export function saveDeviceName(name: string): void {
  try {
    if (name.trim()) localStorage.setItem(DEVICE_NAME_KEY, name.trim().slice(0, 60))
    else localStorage.removeItem(DEVICE_NAME_KEY)
  } catch {
    // ignorar
  }
}

export function detectDeviceKind(): DeviceKind {
  const standalone = ['standalone', 'window-controls-overlay', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches)
  return standalone ? 'pwa' : 'web'
}

export function detectPlatform(): { browser: string; os: string } {
  const ua = navigator.userAgent
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  return { browser, os }
}

export interface DeviceIdentity {
  id: string
  /** 1 = pestaña principal; 2, 3… pestañas adicionales del mismo navegador */
  ordinal: number
}

/** Intenta quedarse con el id mediante Web Locks; mantiene el bloqueo mientras viva la página. */
function tryLock(id: string): Promise<boolean> {
  return new Promise((resolve) => {
    navigator.locks
      .request(LOCK_PREFIX + id, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false)
          return undefined
        }
        resolve(true)
        return new Promise<void>(() => undefined)
      })
      .catch(() => resolve(false))
  })
}

/** Sin Web Locks: pregunta por BroadcastChannel si otra pestaña ya usa el id. */
let probeChannel: BroadcastChannel | null = null
const ownedIds = new Set<string>()

function probeTaken(id: string): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false)
  if (!probeChannel) {
    probeChannel = new BroadcastChannel('yt-connect-devices')
    probeChannel.addEventListener('message', (e: MessageEvent<{ t: string; id: string }>) => {
      if (e.data?.t === 'who' && ownedIds.has(e.data.id)) probeChannel?.postMessage({ t: 'mine', id: e.data.id })
    })
  }
  const ch = probeChannel
  return new Promise((resolve) => {
    const on = (e: MessageEvent<{ t: string; id: string }>) => {
      if (e.data?.t === 'mine' && e.data.id === id) {
        ch.removeEventListener('message', on)
        window.clearTimeout(timer)
        resolve(true)
      }
    }
    ch.addEventListener('message', on)
    const timer = window.setTimeout(() => {
      ch.removeEventListener('message', on)
      resolve(false)
    }, 200)
    ch.postMessage({ t: 'who', id })
  })
}

function hasLocks(): boolean {
  return typeof navigator !== 'undefined' && 'locks' in navigator && typeof navigator.locks?.request === 'function'
}

async function claim(id: string): Promise<boolean> {
  if (hasLocks()) return tryLock(id)
  const taken = await probeTaken(id)
  if (!taken) ownedIds.add(id)
  return !taken
}

async function countHeldLocks(): Promise<number> {
  try {
    const snap = await navigator.locks.query()
    return (snap.held ?? []).filter((l) => l.name?.startsWith(LOCK_PREFIX)).length
  } catch {
    return 1
  }
}

let identityPromise: Promise<DeviceIdentity> | null = null

/**
 * Id estable por navegador (localStorage). Si otra pestaña ya lo tiene, se usa un id por pestaña
 * guardado en sessionStorage (las pestañas duplicadas copian sessionStorage: también se comprueba).
 */
export function resolveDeviceIdentity(): Promise<DeviceIdentity> {
  if (identityPromise) return identityPromise
  identityPromise = (async () => {
    const main = stableDeviceId()
    if (await claim(main)) return { id: main, ordinal: 1 }
    let tab = storageGet(sessionStorage, TAB_ID_KEY)
    if (!tab || !(await claim(tab))) {
      tab = uuid()
      storageSet(sessionStorage, TAB_ID_KEY, tab)
      await claim(tab)
    }
    const ordinal = hasLocks() ? Math.max(2, await countHeldLocks()) : 2
    return { id: tab, ordinal }
  })()
  return identityPromise
}
