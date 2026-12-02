/**
 * Puente navigator.mediaSession → plugin nativo @capgo/capacitor-media-session.
 *
 * El WebView de Android no publica una sesión multimedia del sistema, así que sin esto no hay
 * controles en la notificación / pantalla de bloqueo y Android puede matar la app en segundo plano.
 * El plugin arranca un servicio en primer plano (mediaPlayback) mientras hay reproducción.
 *
 * En lugar de tocar el reproductor, se sustituye navigator.mediaSession por un objeto compatible
 * que reenvía metadata, estado, posición y manejadores de acciones al plugin. El código existente
 * (PlayerContext) sigue usando la API web estándar.
 */
import { MediaSession as NativeMediaSession } from '@capgo/capacitor-media-session'
import type { MediaSessionAction as NativeAction } from '@capgo/capacitor-media-session'

const NATIVE_ACTIONS: readonly NativeAction[] = ['play', 'pause', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack', 'seekto', 'stop']

const ignore = () => {}

let placeholder = ''

/** Carátula genérica (nota musical sobre fondo oscuro) como data: URL, creada una vez. */
function placeholderArtwork(): string {
  if (placeholder) return placeholder
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    if (!g) return ''
    const bg = g.createLinearGradient(0, 0, 256, 256)
    bg.addColorStop(0, '#2a2a2e')
    bg.addColorStop(1, '#121214')
    g.fillStyle = bg
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.font = '140px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('♪', 128, 136)
    placeholder = c.toDataURL('image/png')
  } catch {
    placeholder = ''
  }
  return placeholder
}

class NativeMediaSessionShim {
  private _metadata: MediaMetadata | null = null
  private _state: MediaSessionPlaybackState = 'none'

  get metadata(): MediaMetadata | null {
    return this._metadata
  }

  set metadata(value: MediaMetadata | null) {
    this._metadata = value
    NativeMediaSession.setMetadata({
      title: value?.title ?? '',
      artist: value?.artist ?? '',
      album: value?.album ?? '',
      // El plugin descarga la primera imagen (http/https/data:). Sin ninguna deja la anterior: se
      // manda una genérica para que no se quede la carátula de otra canción.
      artwork: value?.artwork?.length
        ? Array.from(value.artwork).map((a) => ({ src: a.src, sizes: a.sizes, type: a.type }))
        : [{ src: placeholderArtwork(), sizes: '256x256', type: 'image/png' }],
    }).catch(ignore)
  }

  get playbackState(): MediaSessionPlaybackState {
    return this._state
  }

  set playbackState(value: MediaSessionPlaybackState) {
    this._state = value
    NativeMediaSession.setPlaybackState({ playbackState: value }).catch(ignore)
  }

  setActionHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null): void {
    if (!(NATIVE_ACTIONS as readonly string[]).includes(action)) return
    const nativeAction = action as NativeAction
    // El plugin no permite quitar un manejador: se deja uno vacío
    const cb = handler
      ? (details: { action: NativeAction; seekTime?: number | null }) =>
          handler({ action, seekTime: details.seekTime ?? undefined } as MediaSessionActionDetails)
      : ignore
    NativeMediaSession.setActionHandler({ action: nativeAction }, cb).catch(ignore)
  }

  setPositionState(state?: MediaPositionState): void {
    if (!state) return
    NativeMediaSession.setPositionState({
      duration: state.duration,
      position: state.position,
      playbackRate: state.playbackRate ?? 1,
    }).catch(ignore)
  }

  setMicrophoneActive(): void {}
  setCameraActive(): void {}
}

let installed = false

export function installNativeMediaSession(): void {
  if (installed) return
  installed = true
  // El WebView de Android no expone MediaMetadata ni navigator.mediaSession
  if (typeof globalThis.MediaMetadata === 'undefined') {
    class MediaMetadataPolyfill {
      title: string
      artist: string
      album: string
      artwork: ReadonlyArray<MediaImage>
      constructor(init: MediaMetadataInit = {}) {
        this.title = init.title ?? ''
        this.artist = init.artist ?? ''
        this.album = init.album ?? ''
        this.artwork = init.artwork ?? []
      }
    }
    Object.defineProperty(globalThis, 'MediaMetadata', { configurable: true, writable: true, value: MediaMetadataPolyfill })
  }
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    enumerable: true,
    value: new NativeMediaSessionShim() as unknown as MediaSession,
  })
}
