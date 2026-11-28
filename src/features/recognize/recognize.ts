import { Song, getApi } from '../../services/api'

export interface RecognizeMatch {
  title: string
  artist: string
  album?: string | null
  score: number
}

export interface RecognizeResult {
  match: RecognizeMatch | null
  song: Song | null
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4', 'audio/aac']

/** Primer formato de grabación que admite el navegador (Safari solo graba mp4/aac). '' = el predeterminado. */
export function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return ''
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m
    } catch {
      // ignorar
    }
  }
  return ''
}

export function extensionFor(mime: string): string {
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a'
  if (mime.includes('wav')) return 'wav'
  return 'webm'
}

export function isRecordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export async function recognizeAudio(blob: Blob, signal?: AbortSignal): Promise<RecognizeResult> {
  const form = new FormData()
  const type = blob.type || 'audio/webm'
  form.append('audio', blob, `recording.${extensionFor(type)}`)
  const data = (await getApi().post<RecognizeResult>('/api/recognize', form, { timeout: 60000, signal })).data
  return { match: data?.match ?? null, song: data?.song ?? null }
}
