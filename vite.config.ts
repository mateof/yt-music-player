import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string }

const BASE = '/yt-music-player/'

// `vite build --mode capacitor` (npm run build:android): app Android con rutas relativas y sin service worker
export default defineConfig(({ mode }) => ({
  // Base URL para GitHub Pages (nombre del repositorio); relativa en la app nativa
  base: mode === 'capacitor' ? './' : BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    // Navegadores con soporte de nesting CSS, :has(), etc.; el resto recibe CSS transformado por esbuild
    cssTarget: ['chrome111', 'edge111', 'firefox115', 'safari16.4'],
    rollupOptions: {
      output: {
        // Separar dependencias y textos en español: cambian menos que la app y se cachean aparte
        manualChunks(id) {
          if (id.includes('/src/i18n/locales/es/')) return 'locale-es'
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react'
          if (/node_modules\/(i18next|react-i18next)\//.test(id)) return 'vendor-i18n'
          if (/node_modules\/(axios|lucide-react)\//.test(id)) return 'vendor'
          return undefined
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      disable: mode === 'capacitor',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        globIgnores: ['screenshots/**'],
      },
      manifest: {
        id: BASE,
        name: 'YT Music Player',
        short_name: 'YT Music',
        description: 'Reproductor de YouTube Music con tu propio servidor: biblioteca, podcasts, descargas y modo sin conexión.',
        lang: 'es',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        theme_color: '#141012',
        background_color: '#141012',
        categories: ['music', 'entertainment'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        screenshots: [
          { src: 'screenshots/wide-home.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Inicio con recomendaciones y reproductor' },
          { src: 'screenshots/wide-now-playing.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Ahora suena con letra sincronizada' },
          { src: 'screenshots/narrow-home.png', sizes: '540x1170', type: 'image/png', form_factor: 'narrow', label: 'Inicio en el móvil' },
          { src: 'screenshots/narrow-now-playing.png', sizes: '540x1170', type: 'image/png', form_factor: 'narrow', label: 'Ahora suena en el móvil' },
        ],
        shortcuts: [
          { name: 'Buscar', short_name: 'Buscar', url: `${BASE}#/search`, icons: [{ src: 'shortcuts/search.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Biblioteca', short_name: 'Biblioteca', url: `${BASE}#/library`, icons: [{ src: 'shortcuts/library.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Descargas del servidor', short_name: 'Descargas', url: `${BASE}#/local`, icons: [{ src: 'shortcuts/downloads.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Explorar', short_name: 'Explorar', url: `${BASE}#/explore`, icons: [{ src: 'shortcuts/explore.png', sizes: '96x96', type: 'image/png' }] },
        ],
        launch_handler: { client_mode: ['navigate-existing', 'auto'] },
        // Android: Cookie-Editor → Compartir → YT Music Player abre el login con las cookies
        share_target: {
          action: `${BASE}?share-target=1`,
          method: 'GET',
          enctype: 'application/x-www-form-urlencoded',
          params: { title: 'title', text: 'text', url: 'url' },
        },
      },
    }),
  ],
  server: {
    port: 5174,
    host: '0.0.0.0',
  },
}))
