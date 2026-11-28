const api = globalThis.browser ?? globalThis.chrome
const requestId = new URLSearchParams(location.search).get('id')
const $ = (id) => document.getElementById(id)

function showResult(ok, message) {
  const el = $('result')
  el.textContent = message
  el.className = `status ${ok ? 'ok' : 'err'}`
}

async function init() {
  const pending = await api.runtime.sendMessage({ type: 'pending', requestId })
  if (!pending) {
    showResult(false, 'Esta solicitud ya no existe. Vuelve a pulsar «Conectar» en la web.')
    return
  }
  $('app').textContent = pending.appOrigin || 'desconocida'
  $('backend').textContent = pending.backend
  $('details').hidden = false

  const yt = await api.runtime.sendMessage({ type: 'status' })
  if (yt?.loggedIn) {
    $('yt').textContent = 'Sesión de YouTube Music detectada en este navegador.'
    $('yt').className = 'status ok'
  } else {
    $('yt').textContent = 'No hay sesión de YouTube Music. Inicia sesión primero y vuelve a esta pestaña.'
    $('yt').className = 'status err'
    $('openyt').hidden = false
  }
  $('allow').focus()
}

async function decide(allow) {
  $('allow').disabled = true
  $('deny').disabled = true
  const res = await api.runtime.sendMessage({ type: 'decision', requestId, allow, remember: $('remember').checked })
  showResult(!!res?.ok, res?.message || (allow ? 'Error' : 'Cancelado'))
  if (res?.ok || !allow) setTimeout(() => window.close(), 1800)
  else {
    $('allow').disabled = false
    $('deny').disabled = false
  }
}

$('allow').addEventListener('click', () => decide(true))
$('deny').addEventListener('click', () => decide(false))
$('openyt').addEventListener('click', () => api.tabs.create({ url: 'https://music.youtube.com/' }))
// Al volver tras iniciar sesión, refrescar el estado
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('details').hidden) init()
})
init()
