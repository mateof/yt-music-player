import { Fragment, type MouseEvent } from 'react'
import type { Song } from '../../services/api'
import { TLink } from '../../ui/navigation'

export interface ArtistTarget {
  name: string
  to: string
}

/**
 * «A, B feat. C» → ["A", "B", "C"] (sin repetir, como mucho 4). No se corta por «&» ni «y»: hay grupos
 * que lo llevan en el nombre («Simon & Garfunkel»); si no es un artista, la página por nombre ofrece opciones.
 */
export function splitArtistNames(text: string | null | undefined): string[] {
  if (!text) return []
  const parts = text
    .split(/\s*,\s*|\s+\(?(?:feat\.?|ft\.?|featuring)\s+/i)
    .map((s) => s.replace(/\)$/, ''))
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set(parts)].slice(0, 4)
}

/** Página que busca al artista por su nombre y lleva a su ficha (cuando no se conoce su id). */
export function artistByNameHref(name: string): string {
  return `/artist-name/${encodeURIComponent(name)}`
}

export function artistHref(id: string): string {
  return `/artist/${encodeURIComponent(id)}`
}

/**
 * A qué páginas de artista se puede ir desde una canción: con id si lo trae, si no por nombre.
 * Los episodios no (su «artista» es el podcast).
 */
export function artistTargets(song: Pick<Song, 'artist' | 'artists' | 'artistId' | 'type'>): ArtistTarget[] {
  if (song.type === 'episode') return []
  const out: ArtistTarget[] = []
  const seen = new Set<string>()
  const add = (name: string, to: string) => {
    const key = name.toLowerCase()
    if (!name || seen.has(key)) return
    seen.add(key)
    out.push({ name, to })
  }
  for (const a of song.artists ?? []) add(a.name, a.id ? artistHref(a.id) : artistByNameHref(a.name))
  if (!out.length && song.artistId && song.artist) add(splitArtistNames(song.artist)[0] ?? song.artist, artistHref(song.artistId))
  if (!out.length) for (const name of splitArtistNames(song.artist)) add(name, artistByNameHref(name))
  return out
}

/** Nombres de artista enlazados a su página (por nombre). */
export function ArtistNameLinks({ text, className = '', linkClassName = 'hover:underline hover:text-fg', onNavigate }: {
  text: string | null | undefined
  className?: string
  linkClassName?: string
  onNavigate?: () => void
}) {
  const names = splitArtistNames(text)
  if (!names.length) return text ? <span className={className}>{text}</span> : null
  const click = (e: MouseEvent) => { e.stopPropagation(); onNavigate?.() }
  return (
    <span className={className}>
      {names.map((n, i) => (
        <Fragment key={n}>
          {i > 0 && ', '}
          <TLink to={artistByNameHref(n)} className={linkClassName} onClick={click}>{n}</TLink>
        </Fragment>
      ))}
    </span>
  )
}
