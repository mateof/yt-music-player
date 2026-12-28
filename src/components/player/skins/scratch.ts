export class Scratch {
  private node: AudioWorkletNode | null = null
  private output: GainNode | null = null
  private tap: AnalyserNode | null = null
  private held = false
  private static loaded = new WeakMap<BaseAudioContext, Promise<void>>()

  async attach(analyser: AnalyserNode | null, recording: boolean): Promise<void> {
    if (!analyser || this.tap === analyser || !analyser.context.audioWorklet) return
    this.tap = analyser
    const { context } = analyser
    let loading = Scratch.loaded.get(context)
    if (!loading) {
      loading = context.audioWorklet.addModule(`${import.meta.env.BASE_URL}scratch-processor.js`)
      Scratch.loaded.set(context, loading)
    }
    try {
      await loading
    } catch {
      Scratch.loaded.delete(context)
      if (this.tap === analyser) this.tap = null
      return
    }
    if (this.tap !== analyser || this.node) return
    this.node = new AudioWorkletNode(context, 'scratch', { outputChannelCount: [2] })
    this.output = context.createGain()
    analyser.connect(this.node).connect(this.output).connect(context.destination)
    this.setPlaying(recording)
  }

  detach(): void {
    this.release()
    if (this.node) {
      this.tap?.disconnect(this.node)
      this.node.port.postMessage({ stop: true })
      this.node.disconnect()
      this.output?.disconnect()
    }
    this.node = this.output = this.tap = null
  }

  setPlaying(recording: boolean): void {
    this.node?.port.postMessage({ recording })
  }

  hold(): boolean {
    if (!this.node || !this.tap || this.node.context.state !== 'running') return false
    if (this.held) return true
    this.node.port.postMessage({ held: true })
    this.tap.disconnect(this.tap.context.destination)
    this.held = true
    return true
  }

  move(offset: number): void {
    this.node?.port.postMessage({ offset })
  }

  release(): void {
    if (!this.held || !this.tap) return
    this.held = false
    this.node?.port.postMessage({ held: false })
    this.tap.connect(this.tap.context.destination)
  }
}
