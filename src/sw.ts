/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkOnly } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { createPartialResponse } from 'workbox-range-requests'
import { clientsClaim } from 'workbox-core'

declare let self: ServiceWorkerGlobalScope

const OFFLINE_AUDIO = 'offline-audio'

self.skipWaiting()
clientsClaim()

// Shell de la app (HTML, JS, CSS, iconos)
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// HashRouter: todas las navegaciones sirven index.html desde la caché (funciona offline)
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// Miniaturas de YouTube / Google
registerRoute(
  ({ url }) => /(^|\.)ytimg\.com$/.test(url.hostname) || /(^|\.)googleusercontent\.com$/.test(url.hostname) || /(^|\.)ggpht\.com$/.test(url.hostname),
  new CacheFirst({
    cacheName: 'thumbnails',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 800, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  })
)

// Carátulas de las descargas del servidor
registerRoute(
  ({ url }) => url.pathname.includes('/api/local/cover/'),
  new CacheFirst({
    cacheName: 'local-covers',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 500, maxAgeSeconds: 60 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  })
)

/**
 * Audio guardado sin conexión (canciones de YouTube y pistas del servidor).
 * Solo se sirve desde la caché si el usuario lo guardó explícitamente; nunca se
 * añaden respuestas automáticamente (el streaming normal va directo a la red).
 * Las peticiones Range de <audio> se responden con RangeRequestsPlugin.
 */
registerRoute(
  ({ url }) => url.pathname.includes('/api/stream/') || url.pathname.includes('/api/local/stream/'),
  async (options) => {
    const { request } = options
    const cache = await caches.open(OFFLINE_AUDIO)
    const cached = await cache.match(request.url, { ignoreVary: true }) ?? await cache.match(request.url, { ignoreSearch: true, ignoreVary: true })
    if (cached) {
      return request.headers.has('range') ? createPartialResponse(request, cached) : cached
    }
    return new NetworkOnly().handle(options)
  }
)

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

/** Al pulsar una notificación (p. ej. el despertador), traer la app al frente o abrirla. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const client = all.find((c) => new URL(c.url).pathname.startsWith(self.registration.scope.replace(self.location.origin, '')))
    if (client) {
      await client.focus()
      return
    }
    await self.clients.openWindow(self.registration.scope)
  })())
})
