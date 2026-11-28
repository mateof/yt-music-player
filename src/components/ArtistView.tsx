import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlbumSummary, ArtistDetail, getArtist } from '../services/api'
import { SongList } from './SongList'
import { BackButton, Spinner } from './Spinner'

export function ArtistView() {
  const { artistId } = useParams<{ artistId: string }>()
  const navigate = useNavigate()
  const [artist, setArtist] = useState<ArtistDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!artistId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    getArtist(artistId)
      .then((a) => { if (!cancelled) setArtist(a) })
      .catch(() => { if (!cancelled) setError('Error al cargar el artista') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [artistId])

  if (loading) {
    return <div className="flex justify-center py-12"><Spinner /></div>
  }

  if (error || !artist) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">{error || 'Artista no encontrado'}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600">Volver</button>
      </div>
    )
  }

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="flex items-start gap-4 mb-6">
        <BackButton onClick={() => navigate(-1)} />
        {artist.thumbnail && (
          <img src={artist.thumbnail} alt={artist.name} className="w-24 h-24 sm:w-32 sm:h-32 object-cover rounded-full flex-shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-white mb-1">{artist.name}</h1>
          {artist.description && <p className="text-sm text-gray-400 line-clamp-4">{artist.description}</p>}
        </div>
      </div>

      {artist.songs.length > 0 && (
        <section className="mb-8">
          <SongList songs={artist.songs} title="Canciones populares" showActions />
        </section>
      )}

      <AlbumGrid title="Albumes" albums={artist.albums} />
      <AlbumGrid title="Singles y EPs" albums={artist.singles} />
    </div>
  )
}

function AlbumGrid({ title, albums }: { title: string; albums: AlbumSummary[] }) {
  const navigate = useNavigate()
  if (!albums || albums.length === 0) return null
  return (
    <section className="mb-8">
      <h2 className="text-xl font-bold text-white mb-4">{title}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {albums.map((al) => (
          <button
            key={al.albumId}
            onClick={() => navigate(`/album/${encodeURIComponent(al.albumId)}`)}
            className="text-left group"
          >
            {al.thumbnail ? (
              <img src={al.thumbnail} alt={al.title} loading="lazy" className="w-full aspect-square object-cover rounded-lg group-hover:opacity-80 transition-opacity" />
            ) : (
              <div className="w-full aspect-square bg-gray-700 rounded-lg" />
            )}
            <p className="mt-2 text-sm text-white truncate">{al.title}</p>
            <p className="text-xs text-gray-500 truncate">{[al.type, al.year].filter(Boolean).join(' · ')}</p>
          </button>
        ))}
      </div>
    </section>
  )
}
