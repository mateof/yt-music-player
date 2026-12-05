import { useTranslation } from 'react-i18next'
import { AudioLines, CircleSlash, Square, TriangleAlert } from 'lucide-react'
import { Spinner } from '../../ui/primitives'
import { PreviewMeta, failedStatus, togglePreview, usePreview } from './preview'

/** Botón ▶ de muestra para una fila de canción. `src` se calcula al pulsar. */
export function PreviewButton({ song, src, className = '' }: { song: PreviewMeta; src: () => string; className?: string }) {
  const { t } = useTranslation('common')
  const preview = usePreview()
  const mine = preview?.videoId === song.videoId ? preview : null
  const failed = failedStatus(mine)
  const label = mine && !failed ? t('preview.stop', { title: song.title }) : t('preview.play', { title: song.title })
  return (
    <button
      type="button"
      className={`icon-btn icon-btn-sm relative shrink-0 ${mine?.status === 'playing' ? 'text-accent' : ''} ${className}`}
      onClick={() => togglePreview(song, src())}
      aria-label={label}
      aria-pressed={!!mine && !failed}
      title={mine?.status === 'notfound' ? t('preview.notFound') : mine?.status === 'error' ? t('preview.error') : label}
    >
      {mine?.status === 'loading' ? (
        <Spinner className="size-4" />
      ) : mine?.status === 'playing' ? (
        <>
          <Square className="size-3.5 fill-current" aria-hidden />
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36" aria-hidden>
            <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeOpacity={0.25} strokeWidth="2" />
            <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${mine.progress * 100.5} 100.5`} />
          </svg>
        </>
      ) : mine?.status === 'notfound' ? (
        <CircleSlash className="size-4 text-muted" aria-hidden />
      ) : mine?.status === 'error' ? (
        <TriangleAlert className="size-4 text-warning" aria-hidden />
      ) : (
        <AudioLines className="size-4" aria-hidden />
      )}
    </button>
  )
}
