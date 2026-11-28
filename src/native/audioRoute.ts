/**
 * Pausa al desconectar auriculares (Bluetooth o cable) en la app Android.
 *
 * El WebView no pausa solo (Chrome para Android sí), así que el plugin nativo AudioRoute reenvía
 * ACTION_AUDIO_BECOMING_NOISY: el sistema lo emite justo antes de pasar el audio al altavoz.
 */
import { registerPlugin } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'
import { isNativeApp } from './platform'

interface AudioRoutePlugin {
  addListener(event: 'becomingNoisy', fn: () => void): Promise<PluginListenerHandle>
}

const AudioRoute = registerPlugin<AudioRoutePlugin>('AudioRoute')

/** Llama a `onDisconnect` cuando se desconecta la salida de audio actual. Devuelve la limpieza. */
export function onAudioOutputDisconnected(onDisconnect: () => void): () => void {
  if (!isNativeApp()) return () => {}
  const handle = AudioRoute.addListener('becomingNoisy', onDisconnect)
  return () => { handle.then((h) => h.remove()).catch(() => {}) }
}
