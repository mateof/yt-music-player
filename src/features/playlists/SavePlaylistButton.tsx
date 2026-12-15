import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LibraryBig, Plus } from 'lucide-react'
import { canSavePlaylist, getErrorMessage, setPlaylistSaved } from '../../services/api'
import { useApp } from '../../context/AppContext'
import { toast } from '../../ui/toast'
import { useLibraryPlaylists } from './libraryPlaylists'

/**
 * «Guardar en la biblioteca» una playlist de otro, como en YouTube Music: aparece en Biblioteca (sin
 * poder editarla). Si está guardada se sabe por la lista de la biblioteca, que la app ya tiene.
 * No se muestra sin sesión de YouTube, con playlists propias, mixes/radios ni con servidores
 * anteriores a la 1.4.26 (su lista no trae `owned`).
 */
export function SavePlaylistButton({ playlistId, title }: { playlistId: string; title: string }) {
  const { t } = useTranslation('playlist')
  const app = useApp()
  const library = useLibraryPlaylists(app.isAuthenticated && canSavePlaylist(playlistId))
  // Lo último que ha pulsado el usuario, hasta que la lista de la biblioteca se vuelva a pedir
  const [override, setOverride] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => setOverride(null), [playlistId])

  const list = library.data
  if (!list || !list.some((p) => 'owned' in p)) return null
  const entry = list.find((p) => p.playlistId === playlistId)
  if (entry && entry.owned !== false) return null // es tuya
  const saved = override ?? !!entry

  const change = async (on: boolean) => {
    setBusy(true)
    setOverride(on)
    try {
      await setPlaylistSaved(playlistId, on)
      if (on) toast(t('savedToLibrary', { title }), 'success')
      else toast(t('removedFromLibrary', { title }), 'info', { action: { label: t('undo'), onClick: () => void change(true) } })
    } catch (e) {
      setOverride(!on)
      toast(getErrorMessage(e, t('saveToLibraryFailed')), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      // «Reproducir» ya es el botón principal de la cabecera
      className={`btn btn-secondary h-12 ${saved ? 'text-accent' : ''}`}
      aria-pressed={saved}
      disabled={busy}
      onClick={() => void change(!saved)}
      title={saved ? t('removeFromLibrary') : undefined}
    >
      {saved ? <LibraryBig className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
      {saved ? t('inLibrary') : t('saveToLibrary')}
    </button>
  )
}
