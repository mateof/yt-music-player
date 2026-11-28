import { useEffect, useRef, useState } from 'react'
import { Lyrics, getLyrics } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { Spinner } from './Spinner'

/** Letra de la canción actual; si hay letra sincronizada, resalta la línea actual. */
export function LyricsPanel() {
  const player = usePlayer()
  const videoId = player.currentSong?.videoId ?? null
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const activeRef = useRef<HTMLParagraphElement | null>(null)

  useEffect(() => {
    if (!videoId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setLyrics(null)
    getLyrics(videoId)
      .then((l) => { if (!cancelled) setLyrics(l) })
      .catch(() => { if (!cancelled) setError('No se pudo cargar la letra') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [videoId])

  const ms = player.playback.currentTime * 1000
  const synced = lyrics?.synced && lyrics.synced.length > 0 ? lyrics.synced : null
  let activeIdx = -1
  if (synced) {
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].start_ms <= ms) activeIdx = i
      else break
    }
  }

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [activeIdx])

  if (!videoId) return <p className="text-center text-gray-500 py-8">La letra solo esta disponible para canciones de YouTube Music</p>
  if (loading) return <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-red-500" /></div>
  if (error) return <p className="text-center text-red-400 py-8">{error}</p>
  if (!lyrics || (!lyrics.lyrics && !synced)) return <p className="text-center text-gray-500 py-8">Esta cancion no tiene letra disponible</p>

  return (
    <div className="overflow-y-auto h-full px-2 text-center">
      {synced ? (
        <div className="space-y-3 py-8">
          {synced.map((line, i) => (
            <p
              key={i}
              ref={i === activeIdx ? activeRef : undefined}
              onClick={() => player.seek(line.start_ms / 1000)}
              className={`cursor-pointer transition-all ${i === activeIdx ? 'text-white text-xl font-semibold' : 'text-gray-500 text-lg hover:text-gray-300'}`}
            >
              {line.text || '♪'}
            </p>
          ))}
        </div>
      ) : (
        <p className="whitespace-pre-line text-gray-200 leading-relaxed py-4">{lyrics.lyrics}</p>
      )}
      {lyrics.source && <p className="text-xs text-gray-600 py-4">{lyrics.source}</p>}
    </div>
  )
}
