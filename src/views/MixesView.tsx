import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Play, Shuffle, Sparkles } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { usePlayer } from '../player/PlayerContext'
import { getMixes } from '../services/stats'
import { useAsync } from '../ui/useAsync'
import { EmptyState, ErrorBox, PageTitle, SkeletonCards } from '../ui/primitives'
import { TLink } from '../ui/navigation'
import { useDocumentTitle } from '../ui/useDocumentTitle'
import { SongList, totalDuration } from '../components/music'
import { MixCollage, mixText, shuffled } from '../features/stats/MixesShelf'
import { formatDuration } from '../i18n/format'

export function MixesView() {
  const { t } = useTranslation('mixes')
  const app = useApp()
  const player = usePlayer()
  const enabled = app.hasFeature('stats')
  const mixes = useAsync(getMixes, [app.backendUrl], { enabled })
  const [params] = useSearchParams()
  const linked = params.get('mix')
  const [open, setOpen] = useState<string | null>(null)
  useDocumentTitle(t('title'))

  // Abrir el mix enlazado desde Inicio (/mixes?mix=<id>)
  useEffect(() => {
    if (!linked || !mixes.data?.some((x) => x.id === linked)) return
    setOpen(linked)
    requestAnimationFrame(() => document.getElementById(`mix-${linked}`)?.scrollIntoView({ block: 'start' }))
  }, [linked, mixes.data])

  const actions = <TLink to="/wrapped" className="btn btn-secondary"><Sparkles className="size-4" aria-hidden /> {t('wrappedLink')}</TLink>

  if (app.health && !enabled) {
    return (
      <div>
        <PageTitle>{t('title')}</PageTitle>
        <EmptyState icon={<Shuffle />} title={t('unavailable.title')}>{t('unavailable.body')}</EmptyState>
      </div>
    )
  }

  // grid-cols-1 (minmax(0, 1fr)) y min-w-0 en cada mix: si no, los títulos largos de la lista
  // desplegada ensanchan la columna más que la pantalla en el móvil
  return (
    <div>
      <PageTitle subtitle={t('subtitle')} actions={enabled ? actions : undefined}>{t('title')}</PageTitle>
      {mixes.error ? (
        <ErrorBox onRetry={mixes.reload}>{mixes.error}</ErrorBox>
      ) : mixes.loading || !mixes.data ? (
        <SkeletonCards count={4} />
      ) : mixes.data.length === 0 ? (
        <EmptyState icon={<Shuffle />} title={t('empty.title')}>{t('empty.body')}</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {mixes.data.map((m) => {
            const txt = mixText(m, t)
            const expanded = open === m.id
            const panelId = `mix-tracks-${m.id}`
            return (
              <section key={m.id} id={`mix-${m.id}`} aria-labelledby={`mix-h-${m.id}`} className={`card min-w-0 p-4 sm:p-5 scroll-mt-24 ${expanded ? 'lg:col-span-2' : ''}`}>
                <div className="flex gap-4 items-center">
                  <MixCollage mix={m} className="!w-28 sm:!w-36 shrink-0 shadow-soft" />
                  <div className="min-w-0 flex-1">
                    <h2 id={`mix-h-${m.id}`} className="text-xl font-bold truncate">{txt.title}</h2>
                    <p className="text-sm text-muted line-clamp-2">{txt.description}</p>
                    <p className="text-xs text-subtle mt-1">{totalDuration(m.tracks) > 0 ? t('meta', { count: m.tracks.length, duration: formatDuration(totalDuration(m.tracks)) }) : t('metaCount', { count: m.tracks.length })}</p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => player.playSongs(m.tracks, 0)} aria-label={t('play', { title: txt.title })}>
                        <Play className="size-4 fill-current" aria-hidden /> {t('actions.play')}
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => player.playSongs(shuffled(m.tracks), 0)} aria-label={t('shuffleLabel', { title: txt.title })}>
                        <Shuffle className="size-4" aria-hidden /> {t('actions.shuffle')}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(expanded ? null : m.id)}>
                        <ChevronDown className={`size-4 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden /> {expanded ? t('actions.hide') : t('actions.show')}
                      </button>
                    </div>
                  </div>
                </div>
                {expanded && (
                  <div id={panelId} className="mt-4">
                    <SongList songs={m.tracks} showAlbum contextLabel={txt.title} />
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
