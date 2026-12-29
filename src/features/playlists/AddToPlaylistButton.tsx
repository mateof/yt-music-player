import { ListPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../../context/AppContext'
import type { Song } from '../../services/api'

export function AddToPlaylistButton({ song, className = 'icon-btn icon-btn-sm' }: { song: Song; className?: string }) {
  const { t } = useTranslation('dialogs')
  const app = useApp()
  return (
    <button type="button" className={className} onClick={() => app.openAddToPlaylist(song)} aria-haspopup="dialog" aria-label={t('addToPlaylist.title')} title={t('addToPlaylist.title')}>
      <ListPlus className="size-5" aria-hidden />
    </button>
  )
}
