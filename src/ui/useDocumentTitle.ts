import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

/** Pone el título del documento ("Vista · YT Music Player") y lo restaura al salir. */
export function useDocumentTitle(title: string | null | undefined): void {
  const { t } = useTranslation()
  useEffect(() => {
    if (!title) return
    const prev = document.title
    document.title = t('documentTitle', { title })
    return () => {
      document.title = prev
    }
  }, [title, t])
}
