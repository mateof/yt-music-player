import { CheckCircle2, Circle, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { clearPosition, getProgress, getSavedPosition, isPlayed, markPlayed, usePositions } from '../../player/positions'
import { MenuItem } from '../../ui/primitives'
import { toast } from '../../ui/toast'

/** Barra de lo escuchado o «Escuchado» si se terminó (episodios, vídeos y archivos largos). */
export function ListenProgress({ id }: { id: string }) {
  const { t } = useTranslation('music')
  usePositions()
  const progress = getProgress(id)
  if (progress === null) return null
  if (isPlayed(id)) {
    return (
      <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent">
        <CheckCircle2 className="size-3.5" aria-hidden /> {t('played')}
      </p>
    )
  }
  return (
    <div className="mt-1 h-1 w-32 rounded-full bg-fg/10 overflow-hidden" role="img" aria-label={t('listened', { percent: Math.round(progress * 100) })}>
      <div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} />
    </div>
  )
}

/** Entradas del menú: marcar como escuchado / no escuchado y empezar desde el principio. */
export function PlayedMenuItems({ id, duration, close }: { id: string; duration?: number | null; close: () => void }) {
  const { t } = useTranslation('music')
  usePositions()
  const played = isPlayed(id)
  const resumable = getSavedPosition(id) !== null
  return (
    <>
      <MenuItem
        icon={played ? <Circle /> : <CheckCircle2 />}
        onClick={() => {
          close()
          if (played) clearPosition(id)
          else markPlayed(id, duration)
          toast(played ? t('toast.markedUnplayed') : t('toast.markedPlayed'), 'success')
        }}
      >
        {played ? t('menu.markUnplayed') : t('menu.markPlayed')}
      </MenuItem>
      {resumable && (
        <MenuItem icon={<RotateCcw />} onClick={() => { close(); clearPosition(id); toast(t('toast.positionCleared'), 'success') }}>
          {t('menu.forgetPosition')}
        </MenuItem>
      )}
    </>
  )
}
