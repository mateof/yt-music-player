import { useTranslation } from 'react-i18next'
import { Shuffle } from 'lucide-react'
import { TFunction } from 'i18next'
import { useApp } from '../../context/AppContext'
import { usePlayer } from '../../player/PlayerContext'
import { hiResThumb } from '../../services/api'
import { Mix, getMixes } from '../../services/stats'
import { useAsync } from '../../ui/useAsync'
import { Cover, Section } from '../../ui/primitives'
import { TLink } from '../../ui/navigation'
import { CardRow, CardRowItem } from '../../components/music'
import { formatClock } from '../../i18n/format'

const KNOWN = ['on-repeat', 'rediscover', 'discover', 'time-of-day'] as const
type KnownMix = (typeof KNOWN)[number]
const isKnown = (id: string): id is KnownMix => (KNOWN as readonly string[]).includes(id)

/** Título y descripción del mix en el idioma de la interfaz (el servidor los manda en español). */
export function mixText(mix: Mix, t: TFunction<'mixes'>): { title: string; description: string } {
  if (!isKnown(mix.id)) return { title: mix.title, description: mix.description }
  const hour = formatClock(new Date().getHours(), 0)
  return { title: t(`kinds.${mix.id}.title`, { hour }), description: t(`kinds.${mix.id}.description`) }
}

/** Collage 2×2 con las primeras carátulas del mix. */
export function MixCollage({ mix, className = '' }: { mix: Mix; className?: string }) {
  const covers = mix.tracks.map((s) => s.thumbnail).filter(Boolean).slice(0, 4) as string[]
  if (covers.length < 4) return <Cover src={hiResThumb(covers[0], 300)} size={240} rounded="rounded-2xl" className={`w-full ${className}`} />
  return (
    <div className={`grid grid-cols-2 aspect-square overflow-hidden rounded-2xl bg-surface2 ${className}`} aria-hidden>
      {covers.map((c, i) => <img key={i} src={hiResThumb(c, 160) ?? ''} alt="" width={120} height={120} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" />)}
    </div>
  )
}

export function shuffled<T>(list: T[]): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Fila de mixes en Inicio (solo si el servidor tiene estadísticas). */
export function MixesShelf() {
  const app = useApp()
  const enabled = app.hasFeature('stats')
  return enabled ? <MixesShelfInner /> : null
}

function MixesShelfInner() {
  const { t } = useTranslation('mixes')
  const app = useApp()
  const player = usePlayer()
  const mixes = useAsync(getMixes, [app.backendUrl])
  const list = mixes.data ?? []
  if (!list.length) return null
  return (
    <Section
      title={<span className="inline-flex items-center gap-2"><Shuffle className="size-5 text-accent" aria-hidden /> {t('shelf.title')}</span>}
      action={<TLink to="/mixes" className="btn btn-ghost btn-sm">{t('shelf.seeAll')}</TLink>}
    >
      <CardRow label={t('shelf.title')}>
        {list.map((m, i) => {
          const txt = mixText(m, t)
          return (
            <CardRowItem key={m.id} index={i}>
              <div className="group relative">
                <TLink to={`/mixes?mix=${encodeURIComponent(m.id)}`} className="block rounded-2xl outline-offset-4" aria-label={txt.title}>
                  <MixCollage mix={m} className="cover-hover" />
                  <p className="mt-2.5 text-sm font-semibold text-fg truncate">{txt.title}</p>
                  <p className="text-xs text-muted truncate">{txt.description}</p>
                </TLink>
                <button
                  type="button"
                  onClick={() => player.playSongs(m.tracks, 0)}
                  className="reveal absolute right-2 top-[calc(100%-5.25rem)] grid place-items-center size-11 rounded-full bg-accent text-on-accent shadow-lift transition-[opacity,translate,scale] hover:scale-105 active:scale-95 group-hover:-translate-y-1"
                  aria-label={t('play', { title: txt.title })}
                >
                  <svg viewBox="0 0 24 24" className="size-5 ml-0.5" fill="currentColor" aria-hidden><path d="M8 5.5v13l10-6.5-10-6.5z" /></svg>
                </button>
              </div>
            </CardRowItem>
          )
        })}
      </CardRow>
    </Section>
  )
}
