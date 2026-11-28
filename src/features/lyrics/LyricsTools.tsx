import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Languages, MicVocal } from 'lucide-react'
import { formatNumber } from '../../i18n/format'
import { TranslationStatus, isTranslationSupported, languageName, useLyricsTranslation } from './translate'

const Karaoke = lazy(() => import('./Karaoke').then((m) => ({ default: m.Karaoke })))

export { useLyricsTranslation }

function statusText(t: TFunction<'lyrics'>, s: TranslationStatus): string {
  switch (s.kind) {
    case 'detecting': return t('translate.detecting')
    case 'downloading': return t('translate.downloading', { percent: formatNumber(s.progress, { style: 'percent' }) })
    case 'translating': return t('translate.translating', { done: formatNumber(s.done), total: formatNumber(s.total) })
    case 'done': return t('translate.from', { source: languageName(s.source) })
    case 'same': return t('translate.same', { language: languageName(s.language) })
    case 'unavailable': return t('translate.unavailable', { source: languageName(s.source), target: languageName(s.target) })
    case 'error': return s.reason === 'undetected' ? t('translate.undetected') : s.reason === 'gesture' ? t('translate.gesture') : t('translate.error')
    default: return ''
  }
}

/**
 * Barra de herramientas de la letra: traducir (si el navegador tiene Translator API) y karaoke
 * (si la letra está sincronizada).
 */
export function LyricsToolbar({ videoId, translation, synced }: { videoId: string; translation: ReturnType<typeof useLyricsTranslation>; synced: boolean }) {
  const { t } = useTranslation('lyrics')
  const [karaoke, setKaraoke] = useState(false)
  const supported = isTranslationSupported()
  if (!supported && !synced) return null
  const s = translation.status
  const busy = s.kind === 'detecting' || s.kind === 'downloading' || s.kind === 'translating'
  const text = translation.visible || s.kind === 'error' || s.kind === 'same' || s.kind === 'unavailable' ? statusText(t, s) : ''
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-2">
        {supported && (
          <button
            type="button"
            className="chip"
            aria-pressed={translation.visible && s.kind === 'done'}
            disabled={busy}
            onClick={() => (translation.visible && s.kind === 'done' ? translation.hide() : translation.start())}
          >
            <Languages className="size-4" aria-hidden /> {translation.visible && s.kind === 'done' ? t('translate.hide') : t('translate.button')}
          </button>
        )}
        {synced && (
          <button type="button" className="chip" onClick={() => setKaraoke(true)}>
            <MicVocal className="size-4" aria-hidden /> {t('karaoke.open')}
          </button>
        )}
      </div>
      <div role="status" aria-live="polite" className="mt-2 text-xs text-muted empty:hidden">
        {text}
        {s.kind === 'downloading' && <progress className="block mt-1 w-48 accent-[var(--c-accent)]" max={1} value={s.progress} aria-hidden />}
      </div>
      {karaoke && (
        <Suspense fallback={null}>
          <Karaoke videoId={videoId} onClose={() => setKaraoke(false)} />
        </Suspense>
      )}
    </div>
  )
}
