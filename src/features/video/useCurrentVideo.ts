import { useEffect, useState } from 'react'
import { usePlayer } from '../../player/PlayerContext'
import { getLocalStreamUrl, getVideoInfo, getVideoUrl } from '../../services/api'

const KEY = 'yt-music-video'

/** Ver el vídeo en «Ahora suena»: se recuerda en el dispositivo para los siguientes elementos. */
export function useVideoPreference(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })
  const set = (v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(KEY, v ? '1' : '0')
    } catch {
      // ignorar
    }
  }
  return [on, set]
}

const infoCache = new Map<string, { hasVideo: boolean; aspect: number | null }>()

/**
 * Vídeo del elemento que suena, si lo tiene: de YouTube (servidor 1.4.9, se pregunta cuando hace
 * falta) o un vídeo descargado al servidor (.mp4).
 */
export function useCurrentVideo(enabled: boolean): { src: string; aspect: number | null } | null {
  // `enabled`: «Ahora suena» abierto (solo entonces se pregunta al servidor)
  const p = usePlayer()
  const cur = p.current
  const videoId = cur?.kind === 'remote' ? cur.song.videoId : null
  const local = cur?.kind === 'local' && cur.track.filename.toLowerCase().endsWith('.mp4') ? cur : null
  const [info, setInfo] = useState<{ id: string; hasVideo: boolean; aspect: number | null } | null>(null)

  useEffect(() => {
    if (!enabled || !videoId) return
    const hit = infoCache.get(videoId)
    if (hit) {
      setInfo({ id: videoId, ...hit })
      return
    }
    let cancelled = false
    getVideoInfo(videoId)
      .then((i) => {
        const value = { hasVideo: i.hasVideo, aspect: i.width && i.height ? i.width / i.height : null }
        infoCache.set(videoId, value)
        if (!cancelled) setInfo({ id: videoId, ...value })
      })
      .catch(() => {
        // servidor antiguo o sin conexión: sin vídeo
        if (!cancelled) setInfo({ id: videoId, hasVideo: false, aspect: null })
      })
    return () => { cancelled = true }
  }, [enabled, videoId])

  if (!enabled) return null
  if (local) return { src: getLocalStreamUrl(local.playlist, local.track.filename), aspect: null }
  if (videoId && info?.id === videoId && info.hasVideo) return { src: getVideoUrl(videoId), aspect: info.aspect }
  return null
}
