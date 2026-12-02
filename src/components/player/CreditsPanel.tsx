import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Info, RefreshCw } from 'lucide-react'
import { CreditRole, SongCredits, getAlbum, getSongCredits } from '../../services/api'
import { EmptyState, SkeletonRows } from '../../ui/primitives'
import { TLink } from '../../ui/navigation'
import { artistByNameHref } from '../../features/artist/artistLinks'
import { ExternalLinks, geniusUrl, wikipediaUrl } from '../../features/info/externalLinks'
import { albumHref, albumSearchHref, useSongAlbum } from '../../features/album/songAlbum'

// Por canción, mientras dure la sesión (el servidor ya los guarda; así no se repite la petición)
const cache = new Map<string, SongCredits>()
// Peticiones en curso: el resumen y la pestaña la comparten
const inflight = new Map<string, Promise<SongCredits>>()

function loadCredits(videoId: string): Promise<SongCredits> {
  let p = inflight.get(videoId)
  if (!p) {
    p = getSongCredits(videoId).finally(() => inflight.delete(videoId))
    inflight.set(videoId, p)
  }
  return p
}

/** Créditos de la canción (compartidos entre el resumen bajo el título y la pestaña). */
export function useSongCredits(videoId: string | null) {
  const [state, setState] = useState<{ id: string | null; data: SongCredits | null; failed: boolean }>({ id: null, data: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!videoId) return
    const hit = cache.get(videoId)
    if (hit) { setState({ id: videoId, data: hit, failed: false }); return }
    let alive = true
    setState({ id: videoId, data: null, failed: false })
    loadCredits(videoId)
      .then((data) => {
        cache.set(videoId, data)
        if (alive) setState({ id: videoId, data, failed: false })
      })
      .catch(() => { if (alive) setState({ id: videoId, data: null, failed: true }) })
    return () => { alive = false }
  }, [videoId, attempt])
  const current = state.id === videoId
  return {
    data: current ? state.data : null,
    failed: current && state.failed,
    retry: () => { if (videoId) cache.delete(videoId); setAttempt((n) => n + 1) },
  }
}

export function namesOf(data: SongCredits | null, role: CreditRole): string[] {
  return data?.sections.find((s) => s.role === role)?.names ?? []
}

const albumYears = new Map<string, string | null>()

function useAlbumYear(albumId: string | null | undefined): string | null {
  const [year, setYear] = useState<{ id: string; year: string | null } | null>(null)
  useEffect(() => {
    if (!albumId) return
    if (albumYears.has(albumId)) { setYear({ id: albumId, year: albumYears.get(albumId) ?? null }); return }
    let alive = true
    getAlbum(albumId)
      .then((a) => { albumYears.set(albumId, a.year ?? null); if (alive) setYear({ id: albumId, year: a.year ?? null }) })
      .catch(() => {})
    return () => { alive = false }
  }, [albumId])
  return albumId && year?.id === albumId ? year.year : null
}

/** Resumen de una línea para debajo del artista: «1975 · Escrita por Freddie Mercury». */
export function useCreditsSummary(videoId: string | null): string | null {
  const { t } = useTranslation('player')
  const { data } = useSongCredits(videoId)
  if (!data) return null
  const writers = namesOf(data, 'writers')
  const parts = [data.year, writers.length ? t('credits.writtenBy', { names: writers.join(', ') }) : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/**
 * Pestaña «Créditos»: año, álbum, intérpretes, autores, productores y sello (de YouTube Music)
 * y enlaces para saber más de la canción en otras webs.
 */
export function CreditsPanel({ videoId, title, artist, album }: {
  videoId: string
  title: string
  artist: string
  album?: { name: string; id?: string | null } | null
}) {
  const { t } = useTranslation('player')
  const { data, failed, retry } = useSongCredits(videoId)
  // Si la canción llega sin álbum (charts, radios, vídeos, descargas) lo averigua el servidor
  const resolved = useSongAlbum(videoId, album?.id ? { name: album.name, id: album.id } : null).album
  album = resolved ? { name: resolved.name || album?.name || '', id: resolved.id } : album
  // Los vídeos (videoclips) no tienen créditos: el año, del álbum si se conoce
  const albumYear = useAlbumYear(data && !data.year ? album?.id : null)
  const year = data?.year || albumYear
  const query = [title, artist].filter(Boolean).join(' ')
  const links = [
    { name: 'Wikipedia', href: wikipediaUrl(query) },
    { name: 'Genius', href: geniusUrl(query) },
  ]

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain pr-1">
      <h2 className="font-display font-bold text-lg">{t('credits.title')}</h2>
      <p className="truncate text-xs text-muted">{t('credits.subtitle', { title })}</p>

      {failed ? (
        <EmptyState
          icon={<Info />}
          title={t('credits.error')}
          action={<button type="button" className="btn btn-secondary btn-sm" onClick={retry}><RefreshCw className="size-4" aria-hidden /> {t('credits.retry')}</button>}
        />
      ) : !data ? (
        <div className="mt-4"><SkeletonRows count={4} /></div>
      ) : (
        <dl className="mt-4 space-y-4 text-sm">
          {(year || album?.name) && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle">{t('credits.release')}</dt>
              <dd className="mt-1 text-fg">
                {year}
                {year && album?.name && ' · '}
                {album?.name && (
                  <TLink to={album.id ? albumHref(album.id) : albumSearchHref(album.name, artist)} className="hover:underline">{album.name}</TLink>
                )}
              </dd>
            </div>
          )}
          {data.sections.map((s) => (
            <div key={s.label}>
              <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle">{s.role ? t(`credits.roles.${s.role}`) : s.label}</dt>
              <dd className="mt-1 text-fg">
                {s.role === 'performers'
                  ? s.names.map((n, i) => <span key={n}>{i > 0 && ', '}<TLink to={artistByNameHref(n)} className="hover:underline">{n}</TLink></span>)
                  : s.names.join(', ')}
              </dd>
            </div>
          ))}
          {!data.sections.length && <p className="text-muted">{t('credits.empty')}</p>}
        </dl>
      )}

      <div className="mt-6 border-t border-line/50 pt-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle mb-2">{t('credits.learnMore')}</p>
        <ExternalLinks links={links} label={t('credits.learnMore')} />
        <p className="mt-2 text-[11px] text-subtle">{t('credits.externalNote')}</p>
      </div>
    </div>
  )
}
