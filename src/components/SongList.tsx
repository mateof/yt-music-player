import { Song } from '../services/api'
import { SongCard } from './SongCard'
import { usePlayer } from '../player/PlayerContext'

interface SongListProps {
  songs: Song[]
  onPodcastClick?: (podcastId: string) => void
  onRemove?: (song: Song) => void
  title?: string
  /** Muestra botones "Reproducir todo" / "Aleatorio" / "Añadir a la cola". */
  showActions?: boolean
  extra?: (song: Song) => string | null | undefined
}

/** Lista de canciones; al pulsar una, la lista completa pasa a ser la cola. */
export function SongList({ songs, onPodcastClick, onRemove, title, showActions = false, extra }: SongListProps) {
  const player = usePlayer()

  if (songs.length === 0) {
    return null
  }

  const playable = songs.filter((s) => s.videoId && s.type !== 'podcast')

  const playAt = (song: Song) => {
    player.playSongs(playable, Math.max(0, playable.findIndex((s) => s.videoId === song.videoId)))
  }

  return (
    <div className="w-full max-w-3xl mx-auto">
      {title && (
        <h2 className="text-xl font-bold text-white mb-4">{title}</h2>
      )}
      {showActions && playable.length > 0 && <SongListActions songs={playable} />}
      <div className="space-y-1">
        {songs.map((song, index) => (
          <SongCard
            key={`${song.videoId || song.podcastId || 'x'}-${song.setVideoId || index}`}
            song={song}
            onPlay={playAt}
            onPodcastClick={onPodcastClick}
            onRemove={onRemove}
            extra={extra?.(song) ?? null}
          />
        ))}
      </div>
    </div>
  )
}

export function SongListActions({ songs }: { songs: Song[] }) {
  const player = usePlayer()
  const playShuffled = () => {
    if (!player.queue.shuffle) player.toggleShuffle()
    player.playSongs(songs, Math.floor(Math.random() * songs.length))
  }
  const playInOrder = () => {
    if (player.queue.shuffle) player.toggleShuffle()
    player.playSongs(songs, 0)
  }
  return (
    <div className="flex flex-wrap gap-2 mb-4">
      <button onClick={playInOrder} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-full text-sm font-medium">
        Reproducir
      </button>
      <button onClick={playShuffled} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-full text-sm">
        Aleatorio
      </button>
      <button onClick={() => player.addSongsToQueue(songs)} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-full text-sm">
        Añadir a la cola
      </button>
    </div>
  )
}
