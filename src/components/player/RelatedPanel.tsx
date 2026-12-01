import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListEnd, RefreshCw, Sparkles } from 'lucide-react'
import { Song, getRadio } from '../../services/api'
import { usePlayer } from '../../player/PlayerContext'
import { isLongForm } from '../../player/positions'
import { EmptyState, SkeletonRows } from '../../ui/primitives'
import { toast } from '../../ui/toast'
import { SongRow } from '../music'

const LIMIT = 25
// Por canción, mientras dure la sesión: volver a la pestaña no repite la petición
const cache = new Map<string, Song[]>()

/**
 * Canciones relacionadas con la que suena (su radio de YouTube Music), sin las que ya están en la cola.
 * Pulsar una la pone a sonar justo después de la actual, sin tocar el resto de la cola.
 */
export function RelatedPanel({ videoId, title }: { videoId: string | null; title: string }) {
  const { t } = useTranslation('player')
  const player = usePlayer()
  const [state, setState] = useState<{ id: string; songs: Song[] | null; failed: boolean }>({ id: '', songs: null, failed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!videoId) return
    const hit = cache.get(videoId)
    if (hit) { setState({ id: videoId, songs: hit, failed: false }); return }
    let alive = true
    setState({ id: videoId, songs: null, failed: false })
    getRadio(videoId)
      .then((list) => {
        const seen = new Set<string>([videoId])
        const songs = list.filter((s) => s.videoId && !seen.has(s.videoId) && !isLongForm(s) && seen.add(s.videoId)).slice(0, LIMIT)
        cache.set(videoId, songs)
        if (alive) setState({ id: videoId, songs, failed: false })
      })
      .catch(() => { if (alive) setState({ id: videoId, songs: null, failed: true }) })
    return () => { alive = false }
  }, [videoId, attempt])

  if (!videoId) return <EmptyState icon={<Sparkles />} title={t('related.unavailable')} />

  // Las que ya están en la cola no se repiten
  const queued = new Set(player.queue.items.map((i) => (i.kind === 'remote' ? i.song.videoId : i.track.videoId || '')))
  const songs = state.id === videoId && state.songs ? state.songs.filter((s) => !queued.has(s.videoId)) : null

  const playNow = (song: Song) => {
    player.playNextSongs([song])
    player.next()
  }
  const addAll = () => {
    if (!songs?.length) return
    player.addSongsToQueue(songs)
    toast(t('related.allQueued', { count: songs.length }))
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display font-bold text-lg">{t('related.title')}</h2>
          <p className="truncate text-xs text-muted">{t('related.subtitle', { title })}</p>
        </div>
        {songs && songs.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={addAll}>
            <ListEnd className="size-4" aria-hidden /> {t('related.addAll')}
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1" role="list" aria-label={t('related.listLabel', { title })}>
        {state.failed && state.id === videoId ? (
          <EmptyState
            icon={<Sparkles />}
            title={t('related.error')}
            action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => { cache.delete(videoId); setAttempt((n) => n + 1) }}><RefreshCw className="size-4" aria-hidden /> {t('related.retry')}</button>}
          />
        ) : !songs ? (
          <SkeletonRows count={8} />
        ) : songs.length === 0 ? (
          <EmptyState icon={<Sparkles />} title={t('related.empty')} />
        ) : (
          songs.map((s, i) => <SongRow key={s.videoId} song={s} index={i} onPlay={() => playNow(s)} />)
        )}
      </div>
    </div>
  )
}
