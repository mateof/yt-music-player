import { useEffect } from 'react'
import { createLastfmSession, getErrorMessage } from '../services/api'
import { toast } from '../ui/toast'

/** Completa el flujo de Last.fm al volver con ?lastfm-callback=1&token=… */
export function useLastfmCallback() {
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    const token = qs.get('token')
    if (!qs.has('lastfm-callback') || !token) return
    qs.delete('lastfm-callback')
    qs.delete('token')
    const rest = qs.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}#/settings?section=scrobbling`)
    createLastfmSession(token)
      .then((r) => toast(`Last.fm conectado como ${r.username}`, 'success'))
      .catch((e) => toast(getErrorMessage(e, 'No se pudo conectar Last.fm'), 'error'))
  }, [])
}

