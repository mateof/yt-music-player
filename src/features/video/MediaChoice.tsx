import { useTranslation } from 'react-i18next'
import { Music, Video } from 'lucide-react'
import { MediaKind } from '../../services/api'

/** Elegir qué se descarga: solo el audio o el vídeo con su audio (servidor 1.4.9). */
export function MediaChoice({ id, value, onChange }: { id: string; value: MediaKind; onChange: (v: MediaKind) => void }) {
  const { t } = useTranslation('common')
  return (
    <fieldset>
      <legend className="label" id={`${id}-label`}>{t('media.label')}</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={`${id}-label`}>
        {(['audio', 'video'] as const).map((m) => (
          <label key={m} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${value === m ? 'border-accent bg-accent/10 text-accent' : 'border-line hover:bg-surface2'}`}>
            <input type="radio" name={id} value={m} checked={value === m} onChange={() => onChange(m)} className="sr-only" />
            {m === 'audio' ? <Music className="size-4" aria-hidden /> : <Video className="size-4" aria-hidden />}
            {t(`media.${m}`)}
          </label>
        ))}
      </div>
      <p className="hint">{t(value === 'video' ? 'media.videoHint' : 'media.audioHint')}</p>
    </fieldset>
  )
}
