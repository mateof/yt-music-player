// Puente entre la web de YT Music Player y la extensión.
// Sólo acepta mensajes de la propia ventana y del mismo origen; las cookies nunca
// pasan por la página: el envío al servidor lo hace la extensión tras confirmación.
;(() => {
  if (window.__ytmpConnect) return
  window.__ytmpConnect = true

  const api = globalThis.browser ?? globalThis.chrome
  const version = api.runtime.getManifest().version

  const post = (data) => window.postMessage({ source: 'ytmp-extension', ...data }, location.origin)

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== location.origin) return
    const msg = event.data
    if (!msg || msg.source !== 'ytmp-app') return

    if (msg.type === 'ping') {
      post({ type: 'ready', version })
      return
    }

    if (msg.type === 'connect') {
      const requestId = String(msg.requestId || '')
      if (typeof msg.backendUrl !== 'string') {
        post({ type: 'connect-result', requestId, ok: false, message: 'Falta la URL del servidor' })
        return
      }
      try {
        const res = await api.runtime.sendMessage({
          type: 'connect',
          requestId,
          backendUrl: msg.backendUrl,
          apiToken: typeof msg.apiToken === 'string' ? msg.apiToken : '',
        })
        // Si hace falta confirmación, el resultado llega después por connect-result
        if (!res?.pending) post({ type: 'connect-result', requestId, ok: !!res?.ok, message: res?.message || '' })
        else post({ type: 'connect-pending', requestId })
      } catch (e) {
        post({ type: 'connect-result', requestId, ok: false, message: e?.message || 'Error en la extensión' })
      }
    }
  })

  api.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'connect-result') {
      post({ type: 'connect-result', requestId: msg.requestId, ok: !!msg.ok, message: msg.message || '' })
    }
  })

  post({ type: 'ready', version })
})()
