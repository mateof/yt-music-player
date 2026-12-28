import { useEffect, useState } from 'react'
import { Song, SongVersions, getSongVersions } from '../../services/api'
import { isYouTubeId } from '../playback/songStats'
import { isLongForm } from '../../player/positions'

const CACHE_MAX = 50
const cache = new Map<string, SongVersions>()

export function canHaveVersions(song: Song): boolean {
  return isYouTubeId(song.videoId) && song.type !== 'episode' && !song.podcastId && !isLongForm(song)
}

export function versionsHref(song: Pick<Song, 'videoId' | 'title' | 'artist'>): string {
  return `/versions/${encodeURIComponent(song.videoId)}?${new URLSearchParams({ title: song.title, artist: song.artist })}`
}

function remember(videoId: string, data: SongVersions) {
  cache.set(videoId, data)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
}

export function useSongVersions(videoId: string) {
  const [state, setState] = useState<{ id: string; data: SongVersions | null; failed: boolean }>({ id: '', data: null, failed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const hit = cache.get(videoId)
    if (hit) { setState({ id: videoId, data: hit, failed: false }); return }
    let alive = true
    setState({ id: videoId, data: null, failed: false })
    getSongVersions(videoId)
      .then((data) => {
        remember(videoId, data)
        if (alive) setState({ id: videoId, data, failed: false })
      })
      .catch(() => { if (alive) setState({ id: videoId, data: null, failed: true }) })
    return () => { alive = false }
  }, [videoId, attempt])

  const current = state.id === videoId
  return {
    data: current ? state.data : null,
    failed: current && state.failed,
    retry: () => setAttempt((n) => n + 1),
  }
}
