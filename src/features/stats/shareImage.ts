import { hiResThumb } from '../../services/api'

/** Textos ya traducidos que se dibujan en la imagen para compartir. */
export interface ShareCardText {
  title: string
  subtitle: string
  bigNumber: string
  bigLabel: string
  tracksTitle: string
  tracks: Array<{ title: string; artist: string }>
  artistsTitle: string
  artists: string[]
  footer: string
  image?: string | null
}

const W = 1080
const H = 1920

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    // Sin CORS la imagen no carga (en vez de "ensuciar" el canvas y bloquear toBlob)
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    window.setTimeout(() => resolve(null), 4000)
    img.src = src
  })
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

/** Color CSS si el canvas lo entiende (oklch en navegadores modernos); si no, el de reserva. */
function color(ctx: CanvasRenderingContext2D, css: string, fallback: string): string {
  ctx.fillStyle = '#000'
  ctx.fillStyle = css
  return ctx.fillStyle === '#000000' ? fallback : css
}

/** Dibuja una tarjeta vertical 1080×1920 (formato historia) con el resumen. */
export async function renderShareCard(text: ShareCardText): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  const hue = Number(getComputedStyle(document.documentElement).getPropertyValue('--accent-h')) || 25
  const display = '"Plus Jakarta Sans Variable", "Inter Variable", system-ui, sans-serif'
  const sans = '"Inter Variable", system-ui, sans-serif'
  try {
    await Promise.all([document.fonts.load(`800 120px ${display}`), document.fonts.load(`600 40px ${sans}`)])
    await document.fonts.ready
  } catch {
    // fuentes del sistema
  }

  // Fondo
  ctx.fillStyle = color(ctx, `oklch(20% 0.06 ${hue + 30})`, '#2a1220')
  ctx.fillRect(0, 0, W, H)
  const g1 = ctx.createRadialGradient(100, 0, 0, 100, 0, 1300)
  g1.addColorStop(0, color(ctx, `oklch(62% 0.2 ${hue})`, '#e0325a'))
  g1.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, W, H)
  const g2 = ctx.createRadialGradient(W, H, 0, W, H, 1200)
  g2.addColorStop(0, color(ctx, `oklch(48% 0.19 ${hue + 70})`, '#7b2bd1'))
  g2.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g2
  ctx.fillRect(0, 0, W, H)

  const pad = 96
  let y = 170
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'

  // Imagen (artista o canción favorita) en círculo
  const imgSrc = text.image ? hiResThumb(text.image, 544) : null
  const img = imgSrc ? await loadImage(imgSrc) : null
  if (img) {
    const r = 150
    const cx = W - pad - r
    const cy = 250
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2)
    ctx.restore()
  }

  ctx.font = `600 40px ${sans}`
  ctx.globalAlpha = 0.8
  ctx.fillText(fit(ctx, text.subtitle, img ? W - pad * 2 - 340 : W - pad * 2), pad, y)
  ctx.globalAlpha = 1
  y += 100
  ctx.font = `800 92px ${display}`
  const titleMax = img ? W - pad * 2 - 330 : W - pad * 2
  const words = text.title.split(' ')
  let line = ''
  const lines: string[] = []
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > titleMax && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  for (const l of lines.slice(0, 3)) {
    ctx.fillText(fit(ctx, l, titleMax), pad, y)
    y += 104
  }

  y = Math.max(y + 60, 640)
  ctx.font = `800 220px ${display}`
  ctx.fillText(fit(ctx, text.bigNumber, W - pad * 2), pad, y)
  y += 96
  ctx.font = `600 52px ${sans}`
  ctx.globalAlpha = 0.85
  ctx.fillText(fit(ctx, text.bigLabel, W - pad * 2), pad, y)
  ctx.globalAlpha = 1

  const section = (title: string, rows: Array<[string, string?]>, top: number) => {
    let yy = top
    ctx.font = `700 44px ${display}`
    ctx.globalAlpha = 0.75
    ctx.fillText(title.toUpperCase(), pad, yy)
    ctx.globalAlpha = 1
    yy += 78
    rows.slice(0, 5).forEach(([a, b], i) => {
      ctx.font = `800 52px ${display}`
      ctx.fillText(String(i + 1), pad, yy)
      ctx.font = `700 46px ${sans}`
      ctx.fillText(fit(ctx, a, W - pad * 2 - 90), pad + 90, yy)
      if (b) {
        ctx.font = `500 34px ${sans}`
        ctx.globalAlpha = 0.7
        ctx.fillText(fit(ctx, b, W - pad * 2 - 90), pad + 90, yy + 44)
        ctx.globalAlpha = 1
        yy += 108
      } else yy += 76
    })
    return yy
  }

  y += 120
  if (text.tracks.length) y = section(text.tracksTitle, text.tracks.map((tr) => [tr.title, tr.artist]), y) + 20
  if (text.artists.length && y < H - 300) {
    // Artistas en una o dos líneas: «A · B · C»
    ctx.font = `700 44px ${display}`
    ctx.globalAlpha = 0.75
    ctx.fillText(text.artistsTitle.toUpperCase(), pad, y)
    ctx.globalAlpha = 1
    y += 70
    ctx.font = `700 44px ${sans}`
    const maxW = W - pad * 2
    let row = ''
    let rows = 0
    for (const a of text.artists) {
      const next = row ? `${row} · ${a}` : a
      if (ctx.measureText(next).width > maxW && row) {
        ctx.fillText(row, pad, y)
        y += 60
        rows++
        row = a
        if (rows >= 2) break
      } else row = next
    }
    if (row && rows < 2) ctx.fillText(fit(ctx, row, maxW), pad, y)
  }

  ctx.font = `700 38px ${display}`
  ctx.globalAlpha = 0.8
  ctx.fillText(text.footer, pad, H - 110)
  ctx.globalAlpha = 1

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'))
}

/** Comparte la imagen con Web Share (archivos) o, si no se puede, la descarga. */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // NotAllowedError, etc.: descargar
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
