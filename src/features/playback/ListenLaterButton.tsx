import { useTranslation } from 'react-i18next'
import { BookmarkCheck, BookmarkPlus } from 'lucide-react'
import type { Song } from '../../services/api'
import { MenuItem } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { toggleListenLater, useIsInListenLater } from './listenLater'

function useToggle(song: Song) {
  const { t } = useTranslation('playback')
  const saved = useIsInListenLater(song.videoId)
  const toggle = () => {
    const now = toggleListenLater(song)
    toast(now ? t('later.added') : t('later.removed'), now ? 'success' : 'info')
  }
  return { saved, toggle, label: saved ? t('later.remove') : t('later.add') }
}

/** Elemento para el menú de acciones de una canción. */
export function ListenLaterMenuItem({ song, close }: { song: Song; close: () => void }) {
  const { saved, toggle, label } = useToggle(song)
  return (
    <MenuItem icon={saved ? <BookmarkCheck className="text-accent" /> : <BookmarkPlus />} onClick={() => { close(); toggle() }}>
      {label}
    </MenuItem>
  )
}

/** Botón de icono (Ahora suena). */
export function ListenLaterButton({ song, className = 'icon-btn icon-btn-sm' }: { song: Song; className?: string }) {
  const { saved, toggle, label } = useToggle(song)
  return (
    <button type="button" className={className} onClick={toggle} aria-pressed={saved} aria-label={label} title={label}>
      {saved ? <BookmarkCheck className="size-5 text-accent" aria-hidden /> : <BookmarkPlus className="size-5" aria-hidden />}
    </button>
  )
}
