// YT Music Player Connect — service worker (Chrome) / background script (Firefox).
// No guarda estado en variables: el service worker puede terminar en cualquier momento.

const api = globalThis.browser ?? globalThis.chrome
const AUTH_COOKIES = ['SAPISID', '__Secure-3PAPISID', '__Secure-1PAPISID']

/** Cookies de youtube.com del almacén por defecto, sin duplicados (preferencia: .youtube.com). */
async function getYouTubeCookies() {
  const all = await api.cookies.getAll({ domain: 'youtube.com' })
  const byName = new Map()
  for (const c of all) {
    const prev = byName.get(c.name)
    if (!prev || c.domain === '.youtube.com') byName.set(c.name, c)
  }
  return [...byName.values()]
}

async function youtubeStatus() {
  const cookies = await getYouTubeCookies()
  const loggedIn = cookies.some((c) => AUTH_COOKIES.includes(c.name))
  return { loggedIn, count: cookies.length }
}

function normalizeBackend(url) {
  const u = new URL(url)
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('La URL del servidor debe ser http(s)')
  return u.origin + u.pathname.replace(/\/+$/, '')
}

/** Envía las cookies al backend (POST /api/auth/login). */
async function sendToBackend(backendUrl, apiToken) {
  const backend = normalizeBackend(backendUrl)
  const cookies = await getYouTubeCookies()
  if (!cookies.some((c) => AUTH_COOKIES.includes(c.name))) {
    return { ok: false, message: 'No hay sesión de YouTube Music en este navegador. Inicia sesión en music.youtube.com y vuelve a intentarlo.' }
  }
  const cookieString = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
  const headers = { 'Content-Type': 'application/json' }
  if (apiToken) headers['X-API-Key'] = apiToken
  let response
  try {
    response = await fetch(`${backend}/api/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ headers_raw: cookieString }),
    })
  } catch {
    return { ok: false, message: `No se pudo conectar con ${backend}. ¿Está encendido y accesible (HTTPS si la web es HTTPS)?` }
  }
  let data = {}
  try {
    data = await response.json()
  } catch {
    // respuesta sin JSON
  }
  if (response.status === 401) return { ok: false, message: 'Token de acceso del servidor incorrecto.' }
  if (!response.ok || !data.success) {
    return { ok: false, message: data.detail || data.message || `El servidor respondió ${response.status}` }
  }
  return { ok: true, message: data.message || 'Sesión de YouTube Music enviada al servidor' }
}

/** Petición desde la web del reproductor: requiere confirmación explícita del usuario. */
async function handleConnectRequest(msg, sender) {
  const requestId = String(msg.requestId || crypto.randomUUID())
  let backend
  try {
    backend = normalizeBackend(msg.backendUrl)
  } catch (e) {
    return { ok: false, requestId, message: e.message }
  }
  const pending = {
    requestId,
    backend,
    apiToken: msg.apiToken || '',
    appOrigin: sender.origin || (sender.url ? new URL(sender.url).origin : ''),
    tabId: sender.tab?.id ?? null,
    createdAt: Date.now(),
  }
  const { trusted = [] } = await api.storage.local.get('trusted')
  if (trusted.includes(`${pending.appOrigin}|${backend}`)) {
    const result = await sendToBackend(backend, pending.apiToken)
    return { ...result, requestId }
  }
  await api.storage.session.set({ [`pending:${requestId}`]: pending })
  await api.tabs.create({ url: api.runtime.getURL(`confirm.html?id=${encodeURIComponent(requestId)}`) })
  return { pending: true, requestId }
}

/** El usuario respondió en confirm.html. */
async function handleDecision(msg) {
  const key = `pending:${msg.requestId}`
  const { [key]: pending } = await api.storage.session.get(key)
  if (!pending) return { ok: false, message: 'La solicitud ha caducado. Vuelve a pulsar «Conectar» en la web.' }
  await api.storage.session.remove(key)
  let result
  if (!msg.allow) {
    result = { ok: false, message: 'Has cancelado el envío de la sesión.' }
  } else {
    result = await sendToBackend(pending.backend, pending.apiToken)
    if (result.ok && msg.remember) {
      const { trusted = [] } = await api.storage.local.get('trusted')
      const entry = `${pending.appOrigin}|${pending.backend}`
      if (!trusted.includes(entry)) await api.storage.local.set({ trusted: [...trusted, entry] })
    }
  }
  if (pending.tabId != null) {
    try {
      await api.tabs.sendMessage(pending.tabId, { type: 'connect-result', requestId: pending.requestId, ...result })
      await api.tabs.update(pending.tabId, { active: true })
    } catch {
      // la pestaña de la web se cerró
    }
  }
  return result
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  ;(async () => {
    try {
      switch (msg?.type) {
        case 'status':
          sendResponse(await youtubeStatus())
          break
        case 'connect':
          sendResponse(await handleConnectRequest(msg, sender))
          break
        case 'pending':
          sendResponse((await api.storage.session.get(`pending:${msg.requestId}`))[`pending:${msg.requestId}`] ?? null)
          break
        case 'decision':
          sendResponse(await handleDecision(msg))
          break
        case 'send': // desde el popup
          sendResponse(await sendToBackend(msg.backendUrl, msg.apiToken))
          break
        default:
          sendResponse({ ok: false, message: 'Mensaje desconocido' })
      }
    } catch (e) {
      sendResponse({ ok: false, message: e?.message || String(e) })
    }
  })()
  return true // respuesta asíncrona
})

// Re-registrar los orígenes que el usuario añadió (las webs autoalojadas del reproductor)
async function registerExtraOrigins() {
  const { extraOrigins = [] } = await api.storage.local.get('extraOrigins')
  try {
    await api.scripting.unregisterContentScripts({ ids: ['ytmp-extra'] })
  } catch {
    // no existía
  }
  if (!extraOrigins.length) return
  await api.scripting.registerContentScripts([
    { id: 'ytmp-extra', matches: extraOrigins.map((o) => `${o}/*`), js: ['content.js'], runAt: 'document_start' },
  ])
}

api.runtime.onInstalled.addListener(registerExtraOrigins)
api.runtime.onStartup?.addListener(registerExtraOrigins)
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.extraOrigins) registerExtraOrigins()
})
