/**
 * Buscar el servidor en la red local: se pregunta a cada dirección por /api/health (público, sin
 * token) y se quedan las que responden como yt-music-player-server.
 *
 * El navegador no puede saber su IP: en la app Android lo dice el plugin nativo LanInfo; en el
 * navegador se usa la red de la URL guardada o de la página y se puede escribir otra. No se
 * prueban redes a ciegas: recorrer una que no existe deja cientos de conexiones colgadas (~20 s)
 * y el navegador deja de contestar al resto.
 */
import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from '../../native/platform'
import { getBackendUrl, HealthInfo } from '../../services/api'

interface LanInfoPlugin {
  getAddresses(): Promise<{ addresses: { ip: string; prefix: number; name?: string }[] }>
}

const LanInfo = registerPlugin<LanInfoPlugin>('LanInfo')

export const DEFAULT_PORT = 8000
const APP_NAME = 'YouTube Music API'
export const DEFAULT_SUBNET = '192.168.1'
const TIMEOUT_MS = 1500
const CONCURRENCY = 64

export interface FoundServer {
  url: string
  host: string
  version: string
  authRequired: boolean
}

/** «192.168.1» o «192.168.1.x» → «192.168.1» (red /24 privada) o null. */
export function parseSubnet(text: string): string | null {
  const net = text.trim().replace(/\.(x|\*|0)?$/i, '')
  return isPrivateV4(`${net}.1`) ? net : null
}

function isPrivateV4(ip: string): boolean {
  const m = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

/** Redes /24 a recorrer, las seguras primero: las del móvil (app Android) y luego la de la URL guardada y la de la página. */
export async function localSubnets(): Promise<{ subnets: string[]; native: boolean }> {
  const out: string[] = []
  const add = (ip: string) => {
    const net = ip.split('.').slice(0, 3).join('.')
    if (!out.includes(net)) out.push(net)
  }
  let native = false
  if (isNativeApp()) {
    try {
      const { addresses } = await LanInfo.getAddresses()
      // Redes más grandes que /24 (p. ej. 10.0.0.0/16): solo el /24 del móvil, el resto es demasiado
      addresses.filter((a) => isPrivateV4(a.ip)).forEach((a) => add(a.ip))
      native = out.length > 0
    } catch {
      // app antigua sin el plugin
    }
  }
  try {
    const saved = new URL(getBackendUrl()).hostname
    if (isPrivateV4(saved)) add(saved)
  } catch {
    // URL guardada no válida
  }
  if (isPrivateV4(location.hostname)) add(location.hostname)
  return { subnets: out, native }
}

/** ¿Bloqueará el navegador las peticiones http a la red local? (página https) */
export function scanBlocked(): boolean {
  return !isNativeApp() && location.protocol === 'https:'
}

async function probe(url: string, signal: AbortSignal): Promise<FoundServer | null> {
  const ctl = new AbortController()
  const stop = () => ctl.abort()
  signal.addEventListener('abort', stop)
  const timer = window.setTimeout(stop, TIMEOUT_MS)
  try {
    const res = await fetch(`${url}/api/health`, { signal: ctl.signal, cache: 'no-store', credentials: 'omit' })
    if (!res.ok) return null
    const h = (await res.json()) as HealthInfo
    if (h?.status !== 'ok' || (h.app && h.app !== APP_NAME) || !h.version) return null
    return { url, host: new URL(url).host, version: h.version, authRequired: !!h.auth_required }
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}

/**
 * Recorre las redes y avisa de cada servidor encontrado (`onFound`) y del avance (0-1).
 * Se puede cancelar con `signal`.
 */
export async function scanLan(opts: {
  subnets: string[]
  ports?: number[]
  signal: AbortSignal
  onFound: (s: FoundServer) => void
  onProgress: (done: number) => void
}): Promise<void> {
  const ports = opts.ports?.length ? opts.ports : [DEFAULT_PORT]
  const urls: string[] = []
  for (const net of opts.subnets) {
    for (let i = 1; i < 255; i++) for (const port of ports) urls.push(`http://${net}.${i}:${port}`)
  }
  let next = 0
  let done = 0
  const seen = new Set<string>()
  const worker = async () => {
    while (next < urls.length && !opts.signal.aborted) {
      const url = urls[next++]
      const found = await probe(url, opts.signal)
      done++
      if (done % 16 === 0 || done === urls.length) opts.onProgress(done / urls.length)
      if (found && !seen.has(found.url)) {
        seen.add(found.url)
        opts.onFound(found)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  opts.onProgress(1)
}

/** Puertos a probar: el por defecto y el de la URL guardada, si es otro. */
export function scanPorts(): number[] {
  const ports = [DEFAULT_PORT]
  try {
    const u = new URL(getBackendUrl())
    const p = Number(u.port || (u.protocol === 'https:' ? 443 : 80))
    if (p && !ports.includes(p) && u.protocol === 'http:') ports.push(p)
  } catch {
    // ignorar
  }
  return ports
}
