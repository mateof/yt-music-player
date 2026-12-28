import { useSyncExternalStore } from 'react'

const KEY = 'yt-dj-cues'
const HOT_CUES = 8
const MAX_TRACKS = 300

export interface TrackCues {
  main: number
  hot: (number | null)[]
}

const NO_CUES: TrackCues = { main: 0, hot: Array<number | null>(HOT_CUES).fill(null) }

function load(): Record<string, TrackCues> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, TrackCues>
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

let tracks = load()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function save(id: string, cues: TrackCues) {
  const others = Object.entries(tracks)
    .filter(([other]) => other !== id)
    .slice(-(MAX_TRACKS - 1))
  tracks = Object.fromEntries([...others, [id, cues]])
  try {
    localStorage.setItem(KEY, JSON.stringify(tracks))
  } catch {
    void 0
  }
  listeners.forEach((listener) => listener())
}

const cuesOf = (id: string) => tracks[id] ?? NO_CUES

export function setMainCue(id: string, seconds: number) {
  save(id, { ...cuesOf(id), main: seconds })
}

export function setHotCue(id: string, pad: number, seconds: number | null) {
  const cues = cuesOf(id)
  save(id, { ...cues, hot: cues.hot.map((cue, i) => (i === pad ? seconds : cue)) })
}

export function useCues(id: string): TrackCues {
  return useSyncExternalStore(subscribe, () => cuesOf(id))
}
