// Comprueba que el build es una PWA instalable: manifest completo, iconos y capturas
// existentes con el tamaño declarado, y service worker con precache y fallback de navegación.
// Uso: npm run build && npm run check:pwa
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIST = 'dist'
const BASE = '/yt-music-player/'
const errors = []
const ok = (cond, msg) => { if (!cond) errors.push(msg) }

function pngSize(file) {
  const b = readFileSync(file)
  if (b.toString('ascii', 1, 4) !== 'PNG') return null
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
}

const manifestPath = join(DIST, 'manifest.webmanifest')
ok(existsSync(manifestPath), 'Falta dist/manifest.webmanifest')
const m = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf-8')) : {}

for (const k of ['id', 'name', 'short_name', 'description', 'start_url', 'scope', 'display', 'theme_color', 'background_color', 'orientation', 'categories', 'icons', 'screenshots', 'shortcuts', 'share_target', 'launch_handler', 'display_override']) {
  ok(m[k] !== undefined, `manifest: falta "${k}"`)
}
ok(m.start_url?.startsWith(BASE) && m.scope === BASE, 'manifest: start_url/scope deben estar bajo ' + BASE)
ok(m.id?.startsWith(BASE), 'manifest: id estable bajo ' + BASE)
ok(['standalone', 'fullscreen', 'minimal-ui'].includes(m.display), 'manifest: display no instalable')
ok(m.categories?.includes('music'), 'manifest: categoría music')

const icons = m.icons ?? []
const has = (size, purpose) => icons.some((i) => i.sizes === size && (i.purpose ?? 'any').split(' ').includes(purpose))
ok(has('192x192', 'any') && has('512x512', 'any'), 'manifest: iconos 192 y 512 "any"')
ok(has('512x512', 'maskable'), 'manifest: icono 512 maskable')

const checkFile = (src, sizes) => {
  const file = join(DIST, src)
  if (!existsSync(file)) return errors.push(`No existe ${src}`)
  if (sizes && sizes !== 'any' && src.endsWith('.png')) ok(pngSize(file) === sizes, `${src}: tamaño ${pngSize(file)} ≠ ${sizes}`)
}
icons.forEach((i) => checkFile(i.src, i.sizes))
const shots = m.screenshots ?? []
ok(shots.some((s) => s.form_factor === 'wide'), 'manifest: falta captura "wide"')
ok(shots.some((s) => s.form_factor === 'narrow'), 'manifest: falta captura "narrow"')
shots.forEach((s) => checkFile(s.src, s.sizes))
;(m.shortcuts ?? []).forEach((s) => {
  ok(s.url?.startsWith(BASE), `shortcut ${s.name}: url fuera del scope`)
  ;(s.icons ?? []).forEach((i) => checkFile(i.src, i.sizes))
})
ok(m.share_target?.action?.startsWith(BASE) && m.share_target?.method === 'GET', 'share_target: action/method')
ok(existsSync(join(DIST, 'apple-touch-icon.png')), 'Falta apple-touch-icon.png')

// Service worker
const swPath = join(DIST, 'sw.js')
ok(existsSync(swPath), 'Falta dist/sw.js')
if (existsSync(swPath)) {
  const sw = readFileSync(swPath, 'utf-8')
  ok(sw.includes('index.html'), 'sw.js: falta el precache/fallback de index.html')
  ok(/offline-audio/.test(sw), 'sw.js: falta la ruta de audio sin conexión')
}
const html = existsSync(join(DIST, 'index.html')) ? readFileSync(join(DIST, 'index.html'), 'utf-8') : ''
ok(html.includes('rel="manifest"'), 'index.html: no enlaza el manifest')
ok(/registerSW|serviceWorker/.test(html) || existsSync(join(DIST, 'registerSW.js')), 'index.html: no registra el service worker')
ok(html.includes('name="theme-color"'), 'index.html: falta theme-color')

if (errors.length) {
  console.error('PWA: ' + errors.length + ' problemas\n - ' + errors.join('\n - '))
  process.exit(1)
}
console.log(`PWA OK: ${icons.length} iconos, ${shots.length} capturas, ${m.shortcuts.length} accesos directos, share_target y service worker`)
