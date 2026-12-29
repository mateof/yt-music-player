import type { Playlist, PlaylistOption } from '../../services/api'

const AUTOMATIC_PLAYLISTS = new Set(['LM', 'SE', 'RDPN'])

export interface AddTarget extends Playlist {
  canAdd: boolean
}

export function addTargets(library: Playlist[] | null, options: PlaylistOption[] | null): AddTarget[] {
  const accepted = options?.length ? new Set(options.map((o) => o.playlistId)) : null
  const listed = (library ?? [])
    .filter((p) => p.playlistId && !AUTOMATIC_PLAYLISTS.has(p.playlistId) && (accepted || p.owned !== false))
    .map((p) => ({ ...p, canAdd: p.owned === true || !accepted || accepted.has(p.playlistId) }))
  const known = new Set(listed.map((p) => p.playlistId))
  const unlisted = (options ?? [])
    .filter((o) => !known.has(o.playlistId) && !AUTOMATIC_PLAYLISTS.has(o.playlistId))
    .map((o) => ({ playlistId: o.playlistId, title: o.title, thumbnail: null, canAdd: true }))
  return [...unlisted, ...listed]
}
