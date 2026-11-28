import { useEffect } from 'react'
import { createLastfmSession, getErrorMessage } from '../services/api'
import { toast } from '../ui/toast'
import i18n from '../i18n'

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
      .then((r) => toast(i18n.t('shell:lastfm.connected', { username: r.username }), 'success'))
      .catch((e) => toast(getErrorMessage(e, i18n.t('shell:lastfm.error')), 'error'))
  }, [])
}

