import { useCallback, useEffect, useRef, useState } from 'react'
import { pickMimeType } from './recognize'

export type RecorderError = 'permission' | 'no-device' | 'insecure' | 'unsupported' | 'failed'
export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'stopped'

interface Session {
  stream: MediaStream
  recorder: MediaRecorder
  ctx: AudioContext | null
  raf: number
  timer: number
  cancelled: boolean
}

/**
 * Graba `durationMs` del micrófono con MediaRecorder y mide el nivel con un AnalyserNode.
 * Desactiva la cancelación de eco y el control de ganancia: empeoran la huella acústica de la música.
 */
export function useRecorder(durationMs: number) {
  const [status, setStatus] = useState<RecorderStatus>('idle')
  const [error, setError] = useState<RecorderError | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const session = useRef<Session | null>(null)

  const cleanup = useCallback(() => {
    const s = session.current
    if (!s) return
    cancelAnimationFrame(s.raf)
    window.clearInterval(s.timer)
    s.stream.getTracks().forEach((t) => t.stop())
    s.ctx?.close().catch(() => undefined)
    session.current = null
    setLevel(0)
  }, [])

  useEffect(() => cleanup, [cleanup])

  /** Graba y resuelve con el audio, o null si se cancela. */
  const record = useCallback(async (): Promise<Blob | null> => {
    setError(null)
    setElapsed(0)
    if (!window.isSecureContext) {
      setError('insecure')
      return null
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('unsupported')
      return null
    }
    setStatus('requesting')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      setError(name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no-device' : 'failed')
      setStatus('idle')
      return null
    }

    const mimeType = pickMimeType()
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    } catch {
      stream.getTracks().forEach((t) => t.stop())
      setError('unsupported')
      setStatus('idle')
      return null
    }

    // Medidor de nivel (opcional: si falla Web Audio, se graba igualmente)
    let ctx: AudioContext | null = null
    let analyser: AnalyserNode | null = null
    try {
      ctx = new AudioContext()
      analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(analyser)
    } catch {
      ctx = null
      analyser = null
    }

    const s: Session = { stream, recorder, ctx, raf: 0, timer: 0, cancelled: false }
    session.current = s
    const buf = analyser ? new Float32Array(analyser.fftSize) : null
    const tick = () => {
      if (analyser && buf) {
        analyser.getFloatTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
        const rms = Math.sqrt(sum / buf.length)
        setLevel(Math.min(1, rms * 4))
      }
      s.raf = requestAnimationFrame(tick)
    }
    s.raf = requestAnimationFrame(tick)

    const chunks: Blob[] = []
    const start = performance.now()
    return new Promise<Blob | null>((resolve) => {
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      recorder.onstop = () => {
        const cancelled = s.cancelled
        cleanup()
        setStatus('stopped')
        resolve(cancelled || !chunks.length ? null : new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }))
      }
      recorder.onerror = () => {
        s.cancelled = true
        setError('failed')
        if (recorder.state !== 'inactive') recorder.stop()
        else {
          cleanup()
          resolve(null)
        }
      }
      recorder.start(1000)
      setStatus('recording')
      s.timer = window.setInterval(() => {
        const ms = performance.now() - start
        setElapsed(Math.min(ms, durationMs))
        if (ms >= durationMs && recorder.state === 'recording') recorder.stop()
      }, 100)
    })
  }, [cleanup, durationMs])

  const cancel = useCallback(() => {
    const s = session.current
    if (!s) return
    s.cancelled = true
    if (s.recorder.state !== 'inactive') s.recorder.stop()
    else cleanup()
    setStatus('idle')
  }, [cleanup])

  return { status, error, elapsed, level, record, cancel }
}
