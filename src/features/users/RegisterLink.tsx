import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UserPlus } from 'lucide-react'
import { getRegistrationInfo } from '../../services/api'
import { TLink } from '../../ui/navigation'

/** En Ajustes → Conexión: si el servidor tiene el registro abierto, «Crear una cuenta». */
export function RegisterLink({ url }: { url: string }) {
  const { t } = useTranslation('settings')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let alive = true
    setOpen(false)
    if (!url.trim()) return
    const id = window.setTimeout(() => {
      getRegistrationInfo(url).then((r) => { if (alive) setOpen(r.available && r.mode === 'open') }).catch(() => undefined)
    }, 400)
    return () => { alive = false; window.clearTimeout(id) }
  }, [url])
  if (!open) return null
  return (
    <TLink to={`/join?server=${encodeURIComponent(url.trim())}`} className="btn btn-secondary">
      <UserPlus className="size-4" aria-hidden /> {t('join.createHere')}
    </TLink>
  )
}
