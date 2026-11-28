import type { CapacitorConfig } from '@capacitor/cli'

/**
 * App Android nativa (Capacitor). El build web se genera con `vite build --mode capacitor`
 * (base relativa y sin service worker) y se empaqueta desde `dist/`.
 */
const config: CapacitorConfig = {
  appId: 'io.github.mateof.ytmusicplayer',
  appName: 'YT Music Player',
  webDir: 'dist',
  // Sin logs del puente en logcat: en debug Capacitor registra los resultados de los plugins
  // (incluidas las cookies que devuelve YtLogin) y la consola de la WebView
  loggingBehavior: 'none',
  server: {
    // Origen http://localhost: sigue siendo "contexto seguro" (localhost) pero evita el bloqueo
    // de contenido mixto al hablar con un servidor http en la LAN.
    androidScheme: 'http',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#141012',
  },
  plugins: {
    YtLogin: {
      // Borra las cookies del WebView de login (Google/YouTube) tras enviarlas al servidor
      clearCookiesAfterLogin: true,
    },
  },
}

export default config
