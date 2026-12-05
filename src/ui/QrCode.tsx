import { useEffect, useState } from 'react'
import { QrCode as QrIcon } from 'lucide-react'

/** Código QR de `url`, generado en el dispositivo (el enlace no se manda a ningún servicio externo). */
export function QrCode({ url, alt, loadingLabel }: { url: string; alt: string; loadingLabel: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    setFailed(false)
    setSrc(null)
    import('qrcode')
      .then((QR) => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }))
      .then((svg) => { if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
    }
  }, [url])
  if (failed) return <div className="grid place-items-center size-56 rounded-2xl bg-surface2 text-muted"><QrIcon className="size-10" aria-hidden /></div>
  if (!src) return <div className="skeleton size-56 rounded-2xl" aria-busy="true" aria-label={loadingLabel} />
  return <img src={src} width={224} height={224} alt={alt} className="size-56 rounded-2xl bg-white p-3 shadow-soft" />
}
