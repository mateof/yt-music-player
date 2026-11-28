const api = globalThis.browser ?? globalThis.chrome
const $ = (id) => document.getElementById(id)

function showResult(ok, message) {
  $('result').textContent = message
  $('result').className = `status ${ok ? 'ok' : 'err'}`
}

async function refreshStatus() {
  const yt = await api.runtime.sendMessage({ type: 'status' })
  if (yt?.loggedIn) {
    $('yt').textContent = 'Sesión de YouTube Music detectada'
    $('yt').className = 'status ok'
    $('openyt').hidden = true
  } else {
    $('yt').textContent = 'No has iniciado sesión en YouTube Music en este navegador'
    $('yt').className = 'status err'
    $('openyt').hidden = false
  }
}

async function refreshSites() {
  const { extraOrigins = [] } = await api.storage.local.get('extraOrigins')
  $('sites').textContent = extraOrigins.length ? `Webs añadidas: ${extraOrigins.join(', ')}` : ''
}

async function init() {
  const { backendUrl = '', apiToken = '' } = await api.storage.local.get(['backendUrl', 'apiToken'])
  $('backend').value = backendUrl
  $('token').value = apiToken
  await Promise.all([refreshStatus(), refreshSites()])
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const backendUrl = $('backend').value.trim()
  const apiToken = $('token').value.trim()
  await api.storage.local.set({ backendUrl, apiToken })
  $('send').disabled = true
  showResult(true, 'Enviando…')
  const res = await api.runtime.sendMessage({ type: 'send', backendUrl, apiToken })
  showResult(!!res?.ok, res?.message || 'Error')
  $('send').disabled = false
})

$('openyt').addEventListener('click', () => api.tabs.create({ url: 'https://music.youtube.com/' }))

$('addsite').addEventListener('click', async () => {
  // activeTab: abrir el popup cuenta como gesto del usuario y da acceso a la URL de la pestaña
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url || !/^https?:/.test(tab.url)) {
    showResult(false, 'Abre primero la web del reproductor en esta pestaña')
    return
  }
  const origin = new URL(tab.url).origin
  const granted = await api.permissions.request({ origins: [`${origin}/*`] })
  if (!granted) {
    showResult(false, 'Permiso denegado')
    return
  }
  const { extraOrigins = [] } = await api.storage.local.get('extraOrigins')
  if (!extraOrigins.includes(origin)) await api.storage.local.set({ extraOrigins: [...extraOrigins, origin] })
  await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
  showResult(true, `Añadida ${origin}. Recarga la web si no aparece el botón.`)
  refreshSites()
})

init()
