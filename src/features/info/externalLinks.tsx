import { ExternalLink } from 'lucide-react'
import i18n from '../../i18n'

/**
 * Enlaces a webs especializadas para saber más de una canción o un disco. Son solo enlaces (búsquedas):
 * ni la app ni el servidor llaman a esas webs; solo se abren si se pulsan.
 */
function wikiLang(): string {
  const lang = (i18n.language || 'es').slice(0, 2)
  return ['es', 'en', 'gl'].includes(lang) ? lang : 'en'
}

/** Wikipedia en el idioma de la app; `go` abre el artículo directamente si el título coincide */
export const wikipediaUrl = (query: string) => `https://${wikiLang()}.wikipedia.org/w/index.php?search=${encodeURIComponent(query)}&go=Go`
/** Discogs: ediciones, créditos completos, sellos y notas del disco */
export const discogsUrl = (query: string) => `https://www.discogs.com/search/?q=${encodeURIComponent(query)}&type=master`
/** Genius: letras anotadas y la historia de las canciones */
export const geniusUrl = (query: string) => `https://genius.com/search?q=${encodeURIComponent(query)}`

export function ExternalLinks({ links, label }: { links: Array<{ name: string; href: string }>; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {links.map((l) => (
        <a key={l.name} href={l.href} target="_blank" rel="noreferrer noopener" className="chip">
          <ExternalLink className="size-3.5" aria-hidden /> {l.name}
        </a>
      ))}
    </nav>
  )
}
