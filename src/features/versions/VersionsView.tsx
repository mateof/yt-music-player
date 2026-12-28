import { useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../player/PlayerContext'
import { PageTitle } from '../../ui/primitives'
import { useDocumentTitle } from '../../ui/useDocumentTitle'
import { VersionsList } from './VersionsList'
import { useSongVersions } from './versions'

export function VersionsView() {
  const { t } = useTranslation('versions')
  const { videoId = '' } = useParams()
  const [params] = useSearchParams()
  const player = usePlayer()
  const { data } = useSongVersions(videoId)
  const title = params.get('title') || data?.title || ''
  useDocumentTitle(title ? t('pageTitle', { title }) : t('title'))
  return (
    <>
      <PageTitle eyebrow={t('title')} subtitle={params.get('artist')}>{title || t('title')}</PageTitle>
      <VersionsList key={videoId} videoId={videoId} onPlay={(songs, i) => player.playSongs(songs, i)} />
    </>
  )
}
