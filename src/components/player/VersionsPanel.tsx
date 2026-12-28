import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../player/PlayerContext'
import { VersionsList } from '../../features/versions/VersionsList'

export function VersionsPanel({ videoId, title }: { videoId: string; title: string }) {
  const { t } = useTranslation('versions')
  const player = usePlayer()
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="pb-3">
        <h2 className="font-display font-bold text-lg">{t('title')}</h2>
        <p className="truncate text-xs text-muted">{t('subtitle', { title })}</p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
        <VersionsList
          key={videoId}
          videoId={videoId}
          onPlay={(songs, i) => {
            player.playNextSongs([songs[i]])
            player.next()
          }}
        />
      </div>
    </div>
  )
}
