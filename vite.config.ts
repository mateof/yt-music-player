import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string }

export default defineConfig({
  // Base URL for GitHub Pages deployment (repository name)
  base: '/yt-music-player/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'YT Music Player',
        short_name: 'YT Music',
        description: 'Reproductor de musica de YouTube Music',
        theme_color: '#DC2626',
        background_color: '#111827',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/yt-music-player/',
        start_url: '/yt-music-player/',
        lang: 'es',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Miniaturas de YouTube / Google
            urlPattern: ({ url }) =>
              /(^|\.)ytimg\.com$/.test(url.hostname) || /(^|\.)googleusercontent\.com$/.test(url.hostname) || /(^|\.)ggpht\.com$/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'thumbnails',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Audio local guardado para escuchar sin conexion
            urlPattern: ({ url }) => url.pathname.includes('/api/local/stream/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'offline-audio',
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
              matchOptions: { ignoreSearch: true, ignoreVary: true },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5174,
    host: '0.0.0.0',
  },
})
