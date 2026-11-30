import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Search, UserX } from 'lucide-react'
import { hiResThumb, searchCategory } from '../../services/api'
import { useAsync } from '../../ui/useAsync'
import { EmptyState, ErrorBox, PageTitle, SkeletonCards } from '../../ui/primitives'
import { TLink, useTransitionNavigate } from '../../ui/navigation'
import { CardGrid, MediaCard } from '../../components/music'
import { useDocumentTitle } from '../../ui/useDocumentTitle'
import { artistHref } from './artistLinks'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()

/**
 * Ir a un artista del que solo se sabe el nombre (historial, archivos del servidor, estadísticas…):
 * se busca y, si coincide el nombre, se salta a su página; si no, se ofrecen los candidatos.
 */
export function ArtistByNameView() {
  const { name = '' } = useParams<{ name: string }>()
  const { t } = useTranslation('browse')
  const navigate = useTransitionNavigate()
  useDocumentTitle(name)
  const res = useAsync(() => searchCategory(name, 'artists'), [name], { cacheKey: `artist-name:${name}` })
  const results = (res.data?.results ?? []).filter((a) => a.artistId)
  const exact = results.find((a) => norm(a.name) === norm(name))

  useEffect(() => {
    if (exact) navigate(artistHref(exact.artistId), { replace: true })
  }, [exact]) // eslint-disable-line react-hooks/exhaustive-deps

  if (res.error) return <ErrorBox onRetry={res.reload}>{res.error}</ErrorBox>
  if (!res.data || exact) return <SkeletonCards count={6} />
  return (
    <div>
      <PageTitle subtitle={results.length ? t('artistByName.pick') : undefined}>{t('artistByName.title', { name })}</PageTitle>
      {results.length ? (
        <CardGrid>
          {results.slice(0, 12).map((a) => (
            <MediaCard key={a.artistId} round to={artistHref(a.artistId)} title={a.name} subtitle={a.subscribers ? t('artistByName.subscribers', { value: a.subscribers }) : t('artist')} image={hiResThumb(a.thumbnail, 300)} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState
          icon={<UserX />}
          title={t('artistByName.none', { name })}
          action={<TLink to={`/search?q=${encodeURIComponent(name)}`} className="btn btn-secondary"><Search className="size-4" aria-hidden /> {t('artistByName.search')}</TLink>}
        />
      )}
    </div>
  )
}
