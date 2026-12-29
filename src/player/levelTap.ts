type Capturable = HTMLMediaElement & { captureStream?: () => MediaStream }

const IDLE_MS = 2000
const RETRY_MS = 1000

export class LevelTap {
  private ctx: AudioContext | null = null
  private node: AnalyserNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private track: MediaStreamTrack | null = null
  private el: Capturable | null = null
  private users = 0
  private lastRead = 0
  private lastTry = -RETRY_MS
  private watchdog: number | null = null

  retain(): () => void {
    this.users++
    let released = false
    return () => {
      if (released) return
      released = true
      if (--this.users === 0) this.close()
    }
  }

  read(el: Capturable): AnalyserNode | null {
    if (!this.users || !el.captureStream) return null
    const now = performance.now()
    this.lastRead = now
    const following = this.el === el && this.track?.readyState === 'live'
    if ((!following || this.ctx?.state !== 'running') && now - this.lastTry >= RETRY_MS) {
      this.lastTry = now
      try {
        this.open()
        if (!following) this.follow(el)
      } catch {
        return this.node
      }
    }
    return this.node
  }

  private open(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'playback', sinkId: { type: 'none' } } as AudioContextOptions)
      this.node = this.ctx.createAnalyser()
      this.node.fftSize = 256
      this.node.smoothingTimeConstant = 0.82
      this.watchdog = window.setInterval(() => {
        if (this.ctx?.state === 'running' && performance.now() - this.lastRead > IDLE_MS) void this.ctx.suspend().catch(() => undefined)
      }, IDLE_MS)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined)
  }

  private follow(el: Capturable): void {
    const track = el.captureStream!().getAudioTracks().find((t) => t.readyState === 'live')
    if (!track || !this.ctx || !this.node) return
    this.unfollow()
    this.source = this.ctx.createMediaStreamSource(new MediaStream([track]))
    this.source.connect(this.node)
    this.track = track
    this.el = el
  }

  private unfollow(): void {
    this.source?.disconnect()
    this.track?.stop()
    this.source = this.track = this.el = null
  }

  private close(): void {
    if (this.watchdog !== null) window.clearInterval(this.watchdog)
    this.unfollow()
    void this.ctx?.close().catch(() => undefined)
    this.ctx = this.node = this.watchdog = null
    this.lastTry = -RETRY_MS
  }
}
