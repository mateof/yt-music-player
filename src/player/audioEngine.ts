import { EQ_FREQUENCIES } from './audioSettings'
import { LevelTap } from './levelTap'

/**
 * Motor de audio.
 *
 * - Dos <audio> alternos (A/B): el inactivo precarga la siguiente canción para
 *   empalmarla sin hueco o hacer un fundido cruzado (crossfade).
 * - Grafo Web Audio opcional: fuente(A|B) → ganancia(A|B) → EQ 10 bandas → volumen → analizador → salida.
 *   Se crea en el primer gesto del usuario y solo si `processing` está activo.
 *   Una vez conectado un <audio> a Web Audio ya no se puede desconectar: desactivar
 *   el procesado deja el grafo "neutro" hasta recargar.
 * - Cast (Remote Playback / AirPlay) solo sobre el elemento activo; mientras se
 *   castea no se alternan elementos.
 */

type Listener = (...args: unknown[]) => void

export type EngineEvent =
  | 'time' | 'meta' | 'play' | 'pause' | 'waiting' | 'ready' | 'error' | 'ended'
  | 'nearend' | 'swapped' | 'cast' | 'buffer'

interface Slot {
  el: HTMLAudioElement
  url: string | null
  norm: number
  fade: number
  gain: GainNode | null
}

export type CastState = 'unavailable' | 'available' | 'connecting' | 'connected'

export class AudioEngine {
  private slots: [Slot, Slot]
  private activeIdx = 0
  private listeners = new Map<EngineEvent, Set<Listener>>()
  private ctx: AudioContext | null = null
  private eqNodes: BiquadFilterNode[] = []
  private master: GainNode | null = null
  /** Atenuación automática antes del limitador para dejar margen a las subidas del EQ. */
  private preamp: GainNode | null = null
  analyser: AnalyserNode | null = null
  private levelTap = new LevelTap()
  private processingWanted: boolean
  private volume = 1
  private muted = false
  private eqEnabled = false
  private eqGains: number[] = new Array(EQ_FREQUENCIES.length).fill(0)
  private crossfadeSec = 0
  private nearEndFired = false
  private fadeTimer: number | null = null
  private fading = false
  castState: CastState = 'unavailable'
  private castWatchId: number | null = null
  // Velocidad elegida por el usuario y, mientras hay silencio, la velocidad temporal de "saltar silencios"
  private rate = 1
  private silenceRate: number | null = null
  // Reducción de voz (cancelación del canal central): mezcla seca/húmeda antes del EQ
  private dryGain: GainNode | null = null
  private wetGain: GainNode | null = null
  private vocalReduction = false

  constructor(processing: boolean) {
    this.processingWanted = processing
    const make = (): HTMLAudioElement => {
      const el = new Audio()
      el.preload = 'auto'
      // Necesario para poder pasar el audio por Web Audio desde otro origen (el backend envía CORS *)
      el.crossOrigin = 'anonymous'
      el.setAttribute('playsinline', '')
      return el
    }
    this.slots = [
      { el: make(), url: null, norm: 1, fade: 1, gain: null },
      { el: make(), url: null, norm: 1, fade: 0, gain: null },
    ]
    this.slots.forEach((s, i) => this.attach(s.el, i))
    this.watchCast()
  }

  // ---------- Eventos ----------
  on(ev: EngineEvent, fn: Listener): () => void {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set())
    this.listeners.get(ev)!.add(fn)
    return () => this.listeners.get(ev)?.delete(fn)
  }
  private emit(ev: EngineEvent, ...args: unknown[]): void {
    this.listeners.get(ev)?.forEach((fn) => fn(...args))
  }

  private attach(el: HTMLAudioElement, idx: number): void {
    const isActive = () => idx === this.activeIdx
    el.addEventListener('timeupdate', () => {
      if (!isActive()) return
      this.emit('time', el.currentTime)
      const d = el.duration
      if (!this.nearEndFired && isFinite(d) && d > 0) {
        const lead = Math.max(this.crossfadeSec, 0) + 0.35
        if (d - el.currentTime <= lead && d > lead * 2) {
          this.nearEndFired = true
          this.emit('nearend', d - el.currentTime)
        }
      }
    })
    el.addEventListener('loadedmetadata', () => isActive() && this.emit('meta', el.duration))
    el.addEventListener('durationchange', () => isActive() && this.emit('meta', el.duration))
    el.addEventListener('play', () => isActive() && this.emit('play'))
    el.addEventListener('pause', () => isActive() && !this.fading && this.emit('pause'))
    el.addEventListener('waiting', () => isActive() && this.emit('waiting'))
    el.addEventListener('canplay', () => isActive() && this.emit('ready'))
    el.addEventListener('playing', () => isActive() && this.emit('ready'))
    el.addEventListener('error', () => {
      if (!isActive() || !el.getAttribute('src')) return
      this.emit('error', el.error)
    })
    el.addEventListener('ended', () => isActive() && this.emit('ended'))
    // Cuánto audio hay ya descargado (para pintarlo en la barra de progreso)
    const buffer = () => isActive() && this.emit('buffer', bufferedEnd(el))
    el.addEventListener('progress', buffer)
    el.addEventListener('loadeddata', buffer)
    el.addEventListener('seeked', buffer)
    el.addEventListener('emptied', buffer)
  }

  /** Segundos descargados en el tramo que contiene la posición actual. */
  get bufferedEnd(): number {
    return bufferedEnd(this.active)
  }

  get active(): HTMLAudioElement {
    return this.slots[this.activeIdx].el
  }
  private get activeSlot(): Slot {
    return this.slots[this.activeIdx]
  }
  private get idleSlot(): Slot {
    return this.slots[1 - this.activeIdx]
  }

  get currentTime(): number {
    return this.active.currentTime
  }
  get duration(): number {
    return this.active.duration
  }
  get hasMetadata(): boolean {
    return this.active.readyState >= 1
  }
  get paused(): boolean {
    return this.active.paused
  }
  get hasGraph(): boolean {
    return this.ctx !== null
  }
  get processingActive(): boolean {
    return this.ctx !== null && this.processingWanted
  }

  // ---------- Grafo Web Audio ----------
  /** Llamar desde un gesto del usuario (los navegadores exigen interacción para crear el AudioContext). */
  ensureGraph(): void {
    if (!this.processingWanted || this.ctx || this.castState === 'connected') {
      this.ctx?.state === 'suspended' && this.ctx.resume().catch(() => undefined)
      return
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    try {
      const ctx = new Ctx({ latencyHint: 'playback' })
      const master = ctx.createGain()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.82
      const eq = EQ_FREQUENCIES.map((f, i) => {
        const node = ctx.createBiquadFilter()
        node.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking'
        node.frequency.value = f
        node.Q.value = 1.1
        node.gain.value = 0
        return node
      })
      for (let i = 0; i < eq.length - 1; i++) eq[i].connect(eq[i + 1])
      // EQ → margen → limitador → volumen: lo que suba el EQ o la normalización no satura
      const preamp = ctx.createGain()
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -1.5
      limiter.knee.value = 1
      limiter.ratio.value = 20
      limiter.attack.value = 0.002
      limiter.release.value = 0.15
      eq[eq.length - 1].connect(preamp)
      preamp.connect(limiter)
      limiter.connect(master)
      master.connect(analyser)
      analyser.connect(ctx.destination)
      // Etapa previa al EQ: seca (normal) o "karaoke" (L−R + graves del centro)
      const pre = ctx.createGain()
      const dry = ctx.createGain()
      const wet = ctx.createGain()
      pre.connect(dry)
      dry.connect(eq[0])
      const splitter = ctx.createChannelSplitter(2)
      const left = ctx.createGain()
      const right = ctx.createGain()
      right.gain.value = -1
      const side = ctx.createGain()
      side.channelCount = 1
      side.channelCountMode = 'explicit'
      pre.connect(splitter)
      splitter.connect(left, 0)
      splitter.connect(right, 1)
      left.connect(side)
      right.connect(side)
      side.connect(wet)
      // Conservar el bombo y el bajo (suelen ir al centro) con un paso bajo de la mezcla
      const bass = ctx.createBiquadFilter()
      bass.type = 'lowpass'
      bass.frequency.value = 160
      pre.connect(bass)
      bass.connect(wet)
      wet.connect(eq[0])
      this.dryGain = dry
      this.wetGain = wet
      this.applyVocalReduction()
      for (const slot of this.slots) {
        const src = ctx.createMediaElementSource(slot.el)
        const g = ctx.createGain()
        src.connect(g)
        g.connect(pre)
        slot.gain = g
        slot.el.volume = 1
        slot.el.muted = false
      }
      this.ctx = ctx
      this.master = master
      this.preamp = preamp
      this.analyser = analyser
      this.eqNodes = eq
      this.applyEq()
      this.applyGains()
    } catch {
      this.ctx = null
    }
  }

  watchLevels(): { analyser: () => AnalyserNode | null; stop: () => void } {
    const stop = this.levelTap.retain()
    return { analyser: () => this.analyser ?? this.levelTap.read(this.active), stop }
  }

  setProcessing(on: boolean): void {
    this.processingWanted = on
    this.applyEq()
    this.applyGains()
    this.applyVocalReduction()
  }

  private applyEq(): void {
    const on = this.eqEnabled && this.processingWanted
    this.eqNodes.forEach((n, i) => {
      n.gain.value = on ? this.eqGains[i] ?? 0 : 0
    })
    // Margen: bajar tanto como suba la curva real del EQ (las bandas se solapan y suman)
    if (this.preamp && this.ctx) {
      const boost = on ? eqMaxBoostDb(this.eqNodes) : 0
      this.preamp.gain.setTargetAtTime(10 ** (-boost / 20), this.ctx.currentTime, 0.03)
    }
  }

  setEq(enabled: boolean, gains: number[]): void {
    this.eqEnabled = enabled
    this.eqGains = gains.slice()
    this.applyEq()
  }

  // ---------- Velocidad y reducción de voz ----------
  /** Velocidad de reproducción (0.5–3), sin cambiar el tono. */
  setPlaybackRate(rate: number): void {
    this.rate = Math.max(0.5, Math.min(3, rate || 1))
    this.applyRate()
  }

  /** Velocidad temporal mientras se detecta silencio (null = volver a la normal). */
  setSilenceRate(rate: number | null): void {
    this.silenceRate = rate
    this.applyRate()
  }

  get playbackRate(): number {
    return this.rate
  }

  get effectiveRate(): number {
    return this.silenceRate ? Math.max(this.rate, this.silenceRate) : this.rate
  }

  private applyRate(): void {
    const r = this.effectiveRate
    for (const s of this.slots) {
      const el = s.el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean }
      el.preservesPitch = true
      el.webkitPreservesPitch = true
      el.defaultPlaybackRate = r
      if (el.playbackRate !== r) el.playbackRate = r
    }
  }

  /** Reducción de voz por cancelación del canal central (solo con el grafo Web Audio). */
  setVocalReduction(on: boolean): boolean {
    this.vocalReduction = on
    if (on) this.ensureGraph()
    this.applyVocalReduction()
    return !on || this.dryGain !== null
  }

  get vocalReductionActive(): boolean {
    return this.vocalReduction && this.dryGain !== null && this.processingWanted
  }

  private applyVocalReduction(): void {
    if (!this.dryGain || !this.wetGain || !this.ctx) return
    const on = this.vocalReduction && this.processingWanted
    const t = this.ctx.currentTime
    this.dryGain.gain.setTargetAtTime(on ? 0 : 1, t, 0.05)
    this.wetGain.gain.setTargetAtTime(on ? 1 : 0, t, 0.05)
  }

  setCrossfade(seconds: number): void {
    this.crossfadeSec = Math.max(0, Math.min(12, seconds))
  }

  /** Aplica volumen, silencio, normalización y fundido a cada elemento. */
  private applyGains(): void {
    const vol = this.muted ? 0 : this.volume
    if (this.ctx && this.master) {
      // Cambios suaves (un salto brusco de ganancia se oye como un clic)
      const t = this.ctx.currentTime
      this.master.gain.setTargetAtTime(vol, t, 0.015)
      for (const s of this.slots) {
        if (s.gain) s.gain.gain.setTargetAtTime((this.processingWanted ? s.norm : 1) * s.fade, t, 0.015)
      }
    } else {
      for (const s of this.slots) {
        s.el.volume = Math.max(0, Math.min(1, vol * Math.min(1, s.norm) * s.fade))
      }
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    this.applyGains()
  }

  setMuted(m: boolean): void {
    this.muted = m
    this.applyGains()
  }

  /** Ganancia de normalización del elemento activo (o del precargado si `next`). */
  setNormalization(gain: number, next = false): void {
    const slot = next ? this.idleSlot : this.activeSlot
    slot.norm = gain
    this.applyGains()
  }

  // ---------- Carga y transporte ----------
  load(url: string, opts: { autoplay: boolean; normGain?: number }): void {
    this.cancelFade()
    this.nearEndFired = false
    const idle = this.idleSlot
    if (idle.url === url && idle.el.getAttribute('src') && this.castState !== 'connected') {
      // Ya estaba precargada: cambiar de elemento sin recargar
      this.swap(opts.autoplay, opts.normGain)
      return
    }
    const slot = this.activeSlot
    slot.url = url
    slot.norm = opts.normGain ?? 1
    slot.fade = 1
    this.applyGains()
    slot.el.src = url
    slot.el.load()
    this.applyRate()
    if (opts.autoplay) this.play()
  }

  /** Precarga en el elemento inactivo (no durante cast). */
  preload(url: string | null, normGain = 1): void {
    if (this.castState === 'connected' || this.fading) return
    const idle = this.idleSlot
    if (!url) return
    if (idle.url === url) {
      idle.norm = normGain
      return
    }
    idle.url = url
    idle.norm = normGain
    idle.fade = 0
    idle.el.pause()
    idle.el.src = url
    idle.el.preload = 'auto'
    idle.el.load()
    this.applyRate()
    this.applyGains()
  }

  isPreloaded(url: string): boolean {
    const idle = this.idleSlot
    return idle.url === url && idle.el.readyState >= 2
  }

  private swap(autoplay: boolean, normGain?: number): void {
    const old = this.activeSlot
    this.activeIdx = 1 - this.activeIdx
    const now = this.activeSlot
    if (normGain !== undefined) now.norm = normGain
    now.fade = 1
    old.fade = 0
    old.el.pause()
    old.el.removeAttribute('src')
    old.el.load()
    old.url = null
    try {
      now.el.currentTime = 0
    } catch {
      // ignorar
    }
    this.applyGains()
    this.applyRate()
    this.emit('meta', now.el.duration)
    if (autoplay) this.play()
    this.emit('swapped')
  }

  /** Fundido cruzado hacia la canción precargada. Devuelve false si no es posible. */
  crossfadeToPreloaded(normGain?: number): boolean {
    const idle = this.idleSlot
    if (this.crossfadeSec <= 0 || !idle.url || idle.el.readyState < 2 || this.castState === 'connected') return false
    const old = this.activeSlot
    const dur = this.crossfadeSec * 1000
    if (normGain !== undefined) idle.norm = normGain
    idle.fade = 0
    this.applyGains()
    try {
      idle.el.currentTime = 0
    } catch {
      // ignorar
    }
    idle.el.play().catch(() => undefined)
    this.fading = true
    this.activeIdx = 1 - this.activeIdx
    this.nearEndFired = false
    this.emit('meta', idle.el.duration)
    this.emit('swapped')
    const start = performance.now()
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / dur)
      // Curva de igual potencia
      idle.fade = Math.sin((t * Math.PI) / 2)
      old.fade = Math.cos((t * Math.PI) / 2)
      this.applyGains()
      if (t < 1) {
        this.fadeTimer = window.setTimeout(step, 40)
      } else {
        this.fadeTimer = null
        this.fading = false
        old.el.pause()
        old.el.removeAttribute('src')
        old.el.load()
        old.url = null
        old.fade = 0
        this.applyGains()
      }
    }
    step()
    return true
  }

  private cancelFade(): void {
    if (this.fadeTimer !== null) window.clearTimeout(this.fadeTimer)
    this.fadeTimer = null
    if (this.fading) {
      const idle = this.idleSlot
      idle.el.pause()
      idle.el.removeAttribute('src')
      idle.el.load()
      idle.url = null
      idle.fade = 0
      this.activeSlot.fade = 1
      this.fading = false
      this.applyGains()
    }
  }

  play(): Promise<void> {
    this.ensureGraph()
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => undefined)
    return this.active.play()
  }

  pause(): void {
    this.cancelFade()
    this.active.pause()
  }

  seek(t: number): void {
    const el = this.active
    if (!isFinite(t)) return
    const max = isFinite(el.duration) ? el.duration : t
    el.currentTime = Math.max(0, Math.min(t, max))
    if (isFinite(el.duration) && el.duration - el.currentTime > this.crossfadeSec + 1) this.nearEndFired = false
  }

  stop(): void {
    this.cancelFade()
    for (const s of this.slots) {
      s.el.pause()
      s.el.removeAttribute('src')
      s.el.load()
      s.url = null
    }
  }

  get loadedUrl(): string | null {
    return this.activeSlot.url
  }

  // ---------- Cast ----------
  get castSupported(): boolean {
    const el = this.active as unknown as { remote?: unknown; webkitShowPlaybackTargetPicker?: () => void }
    return !!el.remote || typeof el.webkitShowPlaybackTargetPicker === 'function'
  }

  private watchCast(): void {
    const el = this.slots[0].el as HTMLAudioElement & { remote?: RemotePlayback }
    const setState = (s: CastState) => {
      this.castState = s
      this.emit('cast', s)
    }
    if (el.remote) {
      for (const slot of this.slots) {
        const r = (slot.el as HTMLAudioElement & { remote?: RemotePlayback }).remote
        if (!r) continue
        r.addEventListener('connecting', () => setState('connecting'))
        r.addEventListener('connect', () => setState('connected'))
        r.addEventListener('disconnect', () => setState('available'))
      }
      el.remote.watchAvailability((available) => {
        if (this.castState !== 'connected' && this.castState !== 'connecting') setState(available ? 'available' : 'unavailable')
      }).then((id) => {
        this.castWatchId = id
      }).catch(() => {
        // El navegador no permite vigilar disponibilidad (p. ej. ahorro de datos): mostrar el botón igualmente
        setState('available')
      })
    }
    const wk = el as HTMLAudioElement & { webkitShowPlaybackTargetPicker?: () => void }
    if (typeof wk.webkitShowPlaybackTargetPicker === 'function') {
      for (const slot of this.slots) {
        slot.el.addEventListener('webkitplaybacktargetavailabilitychanged', (e) => {
          const ev = e as Event & { availability?: string }
          if (this.castState !== 'connected') setState(ev.availability === 'available' ? 'available' : 'unavailable')
        })
        slot.el.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', () => {
          const wireless = (slot.el as HTMLAudioElement & { webkitCurrentPlaybackTargetIsWireless?: boolean }).webkitCurrentPlaybackTargetIsWireless
          setState(wireless ? 'connected' : 'available')
        })
      }
    }
  }

  /** Abre el selector de dispositivos. Lanza si el navegador lo rechaza. */
  async promptCast(): Promise<void> {
    const el = this.active as HTMLAudioElement & { remote?: RemotePlayback; webkitShowPlaybackTargetPicker?: () => void }
    this.cancelFade()
    // Evitar perder la sesión de cast al alternar: descartar la precarga
    const idle = this.idleSlot
    idle.el.removeAttribute('src')
    idle.el.load()
    idle.url = null
    if (el.remote) {
      await el.remote.prompt()
      return
    }
    const wk = el as HTMLAudioElement & { webkitShowPlaybackTargetPicker?: () => void }
    if (typeof wk.webkitShowPlaybackTargetPicker === 'function') {
      wk.webkitShowPlaybackTargetPicker()
      return
    }
    throw new Error('Remote playback not available in this browser')
  }

  dispose(): void {
    this.stop()
    if (this.castWatchId !== null) {
      const r = (this.slots[0].el as HTMLAudioElement & { remote?: RemotePlayback }).remote
      r?.cancelWatchAvailability(this.castWatchId).catch(() => undefined)
    }
    this.ctx?.close().catch(() => undefined)
  }
}

function bufferedEnd(el: HTMLAudioElement): number {
  const b = el.buffered
  const t = el.currentTime
  let end = 0
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i)
    end = Math.max(end, b.end(i))
  }
  return b.length ? end : 0
}

/** Subida máxima (dB) de la respuesta combinada de los filtros del EQ entre 20 Hz y 20 kHz. */
export function eqMaxBoostDb(nodes: BiquadFilterNode[]): number {
  if (!nodes.length) return 0
  const n = 160
  const freqs = new Float32Array(n)
  for (let i = 0; i < n; i++) freqs[i] = 20 * 1000 ** (i / (n - 1))
  const total = new Float32Array(n)
  const mag = new Float32Array(n)
  const phase = new Float32Array(n)
  for (const node of nodes) {
    node.getFrequencyResponse(freqs, mag, phase)
    for (let i = 0; i < n; i++) total[i] += 20 * Math.log10(Math.max(mag[i], 1e-6))
  }
  return Math.max(0, ...total)
}
