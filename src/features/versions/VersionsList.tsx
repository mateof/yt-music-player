import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Layers, ListEnd, RefreshCw } from 'lucide-react'
import { Song, VersionKind } from '../../services/api'
import { usePlayer } from '../../player/PlayerContext'
import { EmptyState, SkeletonRows } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { SongRow } from '../../components/music'
import { useSongVersions } from './versions'

const PREVIEW = 5

export function VersionsList({ videoId, onPlay }: { videoId: string; onPlay: (songs: Song[], index: number) => void }) {
  const { t } = useTranslation('versions')
  const player = usePlayer()
  const { data, failed, retry } = useSongVersions(videoId)
  const [picked, setPicked] = useState<VersionKind | null>(null)

  if (failed) {
    return (
      <EmptyState
        icon={<Layers />}
        title={t('error')}
        action={<button type="button" className="btn btn-secondary btn-sm" onClick={retry}><RefreshCw className="size-4" aria-hidden /> {t('retry')}</button>}
      />
    )
  }
  if (!data) return <div aria-busy="true" aria-label={t('loading')}><SkeletonRows count={8} /></div>
  if (!data.groups.length) return <EmptyState icon={<Layers />} title={t('empty')} />

  const selected = data.groups.find((g) => g.kind === picked)
  const queueAll = (songs: Song[]) => {
    player.addSongsToQueue(songs)
    toast(t('queued', { count: songs.length }))
  }

  return (
    <>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-3" role="group" aria-label={t('filter')}>
        <button type="button" className="chip shrink-0" aria-pressed={!selected} onClick={() => setPicked(null)}>{t('all')}</button>
        {data.groups.map((g) => (
          <button key={g.kind} type="button" className="chip shrink-0" aria-pressed={selected === g} onClick={() => setPicked(g.kind)}>
            {t(`kinds.${g.kind}`)} <span className="tabular-nums opacity-70">{g.songs.length}</span>
          </button>
        ))}
      </div>
      {(selected ? [selected] : data.groups).map((g) => {
        const songs = selected ? g.songs : g.songs.slice(0, PREVIEW)
        return (
          <section key={g.kind} className="mb-6" aria-label={t(`kinds.${g.kind}`)}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="font-display font-bold min-w-0 truncate">{t(`titles.${g.kind}`)}</h3>
              {selected ? (
                <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => queueAll(g.songs)}><ListEnd className="size-4" aria-hidden /> {t('queueAll')}</button>
              ) : g.songs.length > PREVIEW && (
                <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => setPicked(g.kind)}>{t('seeAll', { count: g.songs.length })} <ChevronRight className="size-4" aria-hidden /></button>
              )}
            </div>
            <div role="list" aria-label={t(`titles.${g.kind}`)}>
              {songs.map((s, i) => <SongRow key={s.videoId} song={s} index={i} onPlay={() => onPlay(g.songs, i)} />)}
            </div>
          </section>
        )
      })}
    </>
  )
}
