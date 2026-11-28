import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookmarkPlus, Play, Trash2 } from 'lucide-react'
import { Song } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { isLongForm } from '../player/positions'
import { RemoveFromListItem, SongRow } from '../components/music'
import { ConfirmDialog } from '../components/dialogs/dialogs'
import { EmptyState, PageTitle, Section } from '../ui/primitives'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { toast } from '../ui/toast'
import { timeAgo } from '../i18n/format'
import { LaterItem, clearListenLater, removeFromListenLater, useListenLater } from '../features/playback/listenLater'

/** "Escuchar más tarde": episodios primero (se reanudan donde se dejaron) y después canciones. */
export function ListenLaterView() {
  const { t } = useTranslation('playback')
  const player = usePlayer()
  const items = useListenLater()
  const [confirmClear, setConfirmClear] = useState(false)
  useDocumentTitle(t('later.title'))

  const { episodes, songs } = useMemo(() => {
    const ep: LaterItem[] = []
    const so: LaterItem[] = []
    for (const it of items) (isLongForm(it.song) ? ep : so).push(it)
    return { episodes: ep, songs: so }
  }, [items])
  const all: Song[] = useMemo(() => [...episodes, ...songs].map((i) => i.song), [episodes, songs])

  const renderList = (list: LaterItem[]) => {
    const tracks = list.map((i) => i.song)
    return (
      <div role="list" className="space-y-0.5">
        {list.map((it, i) => (
          <SongRow
            key={it.song.videoId}
            song={it.song}
            index={i}
            onPlay={() => player.playSongs(tracks, i)}
            trailing={<span className="hidden md:block w-40 text-right text-xs text-subtle whitespace-nowrap shrink-0">{t('later.addedAgo', { ago: timeAgo(it.addedAt) })}</span>}
            extraMenu={(close) => <RemoveFromListItem label={t('later.remove')} onClick={() => { close(); removeFromListenLater(it.song.videoId); toast(t('later.removed')) }} />}
          />
        ))}
      </div>
    )
  }

  return (
    <div>
      <PageTitle
        subtitle={items.length ? t('later.subtitle', { count: items.length }) : undefined}
        actions={items.length > 0 && (
          <>
            <button type="button" className="btn btn-primary" onClick={() => player.playSongs(all, 0)}>
              <Play className="size-4 fill-current" aria-hidden /> {episodes.length ? t('later.resume') : t('later.playAll')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmClear(true)}>
              <Trash2 className="size-4" aria-hidden /> {t('later.clear')}
            </button>
          </>
        )}
      >
        {t('later.title')}
      </PageTitle>

      {items.length === 0 ? (
        <EmptyState icon={<BookmarkPlus />} title={t('later.emptyTitle')}>{t('later.emptyBody')}</EmptyState>
      ) : (
        <>
          {episodes.length > 0 && <Section title={t('later.episodes')}>{renderList(episodes)}</Section>}
          {songs.length > 0 && <Section title={t('later.songs')}>{renderList(songs)}</Section>}
        </>
      )}

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => { clearListenLater(); toast(t('later.cleared')) }}
        title={t('later.clearTitle')}
        confirmLabel={t('later.clear')}
        danger
      >
        {t('later.clearBody')}
      </ConfirmDialog>
    </div>
  )
}
