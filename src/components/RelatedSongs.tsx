import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Play, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { Song, getRadio } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { isLongForm } from '../player/positions'
import { SkeletonRows, Spinner } from '../ui/primitives'
import { SongRow } from './music'

const SEEDS = 3
const LIMIT = 20

/** Hasta `SEEDS` canciones de la lista para buscar relacionadas: la última y otras al azar. */
function pickSeeds(tracks: Song[]): Song[] {
  const usable = tracks.filter((t) => t.videoId && !isLongForm(t))
  if (usable.length <= SEEDS) return usable
  const last = usable[usable.length - 1]
  const rest = usable.slice(0, -1).sort(() => Math.random() - 0.5)
  return [last, ...rest.slice(0, SEEDS - 1)]
}

/** Mezcla las radios de varias canciones (una de cada en turno), sin repetidas ni las ya incluidas. */
export async function relatedTo(tracks: Song[], limit = LIMIT): Promise<Song[]> {
  const seeds = pickSeeds(tracks)
  if (!seeds.length) return []
  const radios = (await Promise.allSettled(seeds.map((s) => getRadio(s.videoId))))
    .map((r) => (r.status === 'fulfilled' ? r.value : []))
  if (radios.every((r) => r.length === 0) && seeds.length) throw new Error('radio')
  const seen = new Set(tracks.map((t) => t.videoId))
  const out: Song[] = []
  for (let i = 0; out.length < limit && radios.some((r) => i < r.length); i++) {
    for (const r of radios) {
      const s = r[i]
      if (!s?.videoId || seen.has(s.videoId) || isLongForm(s)) continue
      seen.add(s.videoId)
      out.push(s)
      if (out.length >= limit) break
    }
  }
  return out
}

interface Props {
  /** Canciones de la lista (semillas y exclusiones). */
  tracks: Song[]
  /** Si se pueden añadir a la lista: botón "+" en cada una. */
  onAdd?: (song: Song) => Promise<boolean>
}

/**
 * "Canciones relacionadas" al final de una playlist, como en YouTube Music. Se cargan al
 * acercarse al final de la página para no pedir radios de listas que no se ven enteras.
 */
export function RelatedSongs({ tracks, onAdd }: Props) {
  const { t } = useTranslation('playlist')
  const player = usePlayer()
  const ref = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const seq = useRef(0)
  const tracksRef = useRef(tracks)
  tracksRef.current = tracks
  const hasTracks = tracks.length > 0

  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setVisible(true) }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  const load = useCallback(async () => {
    const n = ++seq.current
    setLoading(true)
    setFailed(false)
    try {
      const list = await relatedTo(tracksRef.current)
      if (n === seq.current) setSongs(list)
    } catch {
      if (n === seq.current) setFailed(true)
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (visible && hasTracks && songs === null && !loading) load()
  }, [visible, hasTracks, songs, loading, load])

  if (!hasTracks) return null

  const add = async (song: Song) => {
    if (!onAdd) return
    setAdding(song.videoId)
    const ok = await onAdd(song)
    setAdding(null)
    if (ok) setSongs((l) => l?.filter((s) => s.videoId !== song.videoId) ?? l)
  }

  return (
    <section ref={ref} aria-labelledby="related-h" className="mt-10">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 id="related-h" className="font-display font-bold text-xl flex-1 inline-flex items-center gap-2">
          <Sparkles className="size-5 text-accent" aria-hidden /> {t('related.title')}
        </h2>
        {songs && songs.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => player.playSongs(songs, 0)}><Play className="size-4 fill-current" aria-hidden /> {t('related.play')}</button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
          {loading ? <Spinner className="size-4" /> : <RefreshCw className="size-4" aria-hidden />} {t('related.refresh')}
        </button>
      </div>
      <p className="text-sm text-muted mb-3">{onAdd ? t('related.hintAdd') : t('related.hint')}</p>
      {songs === null && !failed ? (
        <SkeletonRows count={5} />
      ) : failed ? (
        <p className="text-sm text-muted py-4">{t('related.failed')}</p>
      ) : songs && songs.length === 0 ? (
        <p className="text-sm text-muted py-4">{t('related.none')}</p>
      ) : (
        <div role="list" aria-label={t('related.title')} aria-busy={loading}>
          {songs!.map((s, i) => (
            <SongRow
              key={s.videoId}
              song={s}
              index={i}
              showAlbum
              onPlay={() => player.playSongs(songs!, i)}
              trailing={onAdd && (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm shrink-0"
                  onClick={() => add(s)}
                  disabled={adding !== null}
                  aria-label={t('related.add', { title: s.title })}
                  title={t('related.add', { title: s.title })}
                >
                  {adding === s.videoId ? <Spinner className="size-4" /> : <Plus className="size-4" aria-hidden />}
                </button>
              )}
            />
          ))}
        </div>
      )}
    </section>
  )
}
