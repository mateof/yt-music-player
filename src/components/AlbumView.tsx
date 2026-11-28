import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlbumDetail, getAlbum } from '../services/api'
import { SongList } from './SongList'
import { BackButton, Spinner } from './Spinner'

export function AlbumView() {
  const { albumId } = useParams<{ albumId: string }>()
  const navigate = useNavigate()
  const [album, setAlbum] = useState<AlbumDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!albumId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    getAlbum(albumId)
      .then((a) => { if (!cancelled) setAlbum(a) })
      .catch(() => { if (!cancelled) setError('Error al cargar el album') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [albumId])

  if (loading) {
    return <div className="flex justify-center py-12"><Spinner /></div>
  }

  if (error || !album) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">{error || 'Album no encontrado'}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600">Volver</button>
      </div>
    )
  }

  // Las pistas de un album suelen venir sin miniatura: usar la del album
  const tracks = album.tracks.map((t) => ({ ...t, thumbnail: t.thumbnail ?? album.thumbnail }))
  const mainArtist = album.artists?.find((a) => a.id)

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="flex items-start gap-4 mb-6">
        <BackButton onClick={() => navigate(-1)} />
        {album.thumbnail && (
          <img src={album.thumbnail} alt={album.title} className="w-24 h-24 sm:w-32 sm:h-32 object-cover rounded-lg flex-shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-white mb-1">{album.title}</h1>
          <p className="text-gray-400">
            {mainArtist?.id ? (
              <button onClick={() => navigate(`/artist/${encodeURIComponent(mainArtist.id!)}`)} className="hover:underline hover:text-white">
                {album.artist}
              </button>
            ) : album.artist}
            {album.year && <span className="text-gray-500"> · {album.year}</span>}
          </p>
          <p className="text-sm text-gray-500 mt-1">{album.trackCount || tracks.length} canciones</p>
          {album.description && <p className="text-sm text-gray-500 line-clamp-3 mt-2">{album.description}</p>}
        </div>
      </div>
      <SongList songs={tracks} showActions />
      {tracks.length === 0 && <div className="text-center py-8 text-gray-500">Este album no tiene canciones disponibles</div>}
    </div>
  )
}
