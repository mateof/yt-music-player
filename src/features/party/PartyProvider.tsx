import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../../context/AppContext'
import { usePlayer, usePlayerTime } from '../../player/PlayerContext'
import { getErrorMessage } from '../../services/api'
import {
  CreatePartyInput, Party, createParty, endParty, getMyParty, nextPartyTrack, partyItemToSong, removePartyItem,
} from '../../services/party'
import { toast } from '../../ui/toast'

/**
 * Fiesta activa del anfitrión.
 * - Carga la fiesta al arrancar (si el servidor la soporta) y la refresca cada ~3 s mientras existe.
 * - Auto-avance: con la reproducción de la fiesta activada, cuando la canción actual está a punto
 *   de terminar (≤ 15 s) o ha terminado y no hay nada detrás en la cola local, pide /next y la
 *   añade a la cola del reproductor. Si la cola de la fiesta está vacía, lo reintenta en el
 *   siguiente sondeo.
 */

const POLL_MS = 3000
const POLL_HIDDEN_MS = 10000
const LEAD_SECONDS = 15
const AUTOPLAY_KEY = 'yt-party-autoplay'

export interface PartyHostApi {
  supported: boolean
  party: Party | null
  loading: boolean
  /** Reproducción automática de la cola de la fiesta activada. */
  autoplay: boolean
  create: (input: CreatePartyInput) => Promise<Party>
  refresh: () => Promise<void>
  startAutoplay: () => Promise<void>
  stopAutoplay: () => void
  end: () => Promise<void>
  remove: (itemId: string) => Promise<void>
}

const PartyContext = createContext<PartyHostApi | null>(null)

export function useParty(): PartyHostApi {
  const ctx = useContext(PartyContext)
  if (!ctx) throw new Error('useParty debe usarse dentro de <PartyProvider>')
  return ctx
}

function readAutoplay(): string | null {
  try {
    return localStorage.getItem(AUTOPLAY_KEY)
  } catch {
    return null
  }
}
function writeAutoplay(code: string | null): void {
  try {
    if (code) localStorage.setItem(AUTOPLAY_KEY, code)
    else localStorage.removeItem(AUTOPLAY_KEY)
  } catch {
    // ignorar
  }
}

export function PartyProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation('party')
  const app = useApp()
  const player = usePlayer()
  const supported = app.hasFeature('party')
  const [party, setParty] = useState<Party | null>(null)
  const [loading, setLoading] = useState(false)
  const [autoplay, setAutoplay] = useState(false)

  const partyRef = useRef(party)
  partyRef.current = party
  const autoplayRef = useRef(autoplay)
  autoplayRef.current = autoplay
  // Con el auto-avance de la fiesta, la siguiente la eligen los invitados: sin relacionadas
  const { setAutoplayBlocked } = player
  useEffect(() => {
    setAutoplayBlocked(autoplay && !!party)
    return () => setAutoplayBlocked(false)
  }, [autoplay, party, setAutoplayBlocked])
  const playerRef = useRef(player)
  playerRef.current = player
  const time = usePlayerTime()
  const timeRef = useRef(time)
  timeRef.current = time
  const inflightRef = useRef(false)
  /** uid del elemento de la cola para el que ya se pidió la siguiente (una vez por canción). */
  const requestedForRef = useRef<string | null>(null)
  /** uid que llegó a sonar: distingue "terminada" de "aún no ha empezado". */
  const playedUidRef = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const p = await getMyParty()
      setParty(p)
      if (!p && autoplayRef.current) {
        setAutoplay(false)
        writeAutoplay(null)
      }
    } catch {
      // error de red puntual: mantener el último estado
    }
  }, [])

  // Cargar la fiesta activa cuando el servidor anuncia la función
  useEffect(() => {
    if (!supported) {
      setParty(null)
      return
    }
    let cancelled = false
    setLoading(true)
    getMyParty()
      .then((p) => {
        if (cancelled) return
        setParty(p)
        if (p && readAutoplay() === p.code) setAutoplay(true)
      })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => {
      cancelled = true
    }
  }, [supported, app.backendUrl])

  /** Pide la siguiente canción de la fiesta y la pone a sonar o la encola. */
  const advance = useCallback(async (mode: 'start' | 'append') => {
    const p = partyRef.current
    if (!p || inflightRef.current) return false
    inflightRef.current = true
    try {
      const item = await nextPartyTrack(p.code)
      if (!item) return false
      const song = partyItemToSong(item)
      const pl = playerRef.current
      if (mode === 'start' || !pl.current) {
        pl.playSongs([song], 0)
      } else {
        const ended = !pl.playback.isPlaying && timeRef.current.currentTime === 0 && playedUidRef.current === pl.current.uid
        pl.addSongsToQueue([song])
        // Si la anterior ya terminó, el reproductor está parado: saltar a la nueva
        if (ended) pl.next()
      }
      refresh()
      return true
    } catch (e) {
      toast(getErrorMessage(e, t('errors.next')), 'error')
      return false
    } finally {
      inflightRef.current = false
    }
  }, [refresh, t])

  /** ¿Hace falta pedir la siguiente ya? */
  const shouldAdvance = useCallback(() => {
    const pl = playerRef.current
    if (!autoplayRef.current || !partyRef.current) return false
    const cur = pl.current
    if (!cur) return true
    // Aún quedan canciones detrás en la cola local (no contar "repetir todo")
    if (pl.queue.pos < pl.queue.items.length - 1) return false
    if (requestedForRef.current === cur.uid) return false
    const { duration, isPlaying, isLoading } = pl.playback
    const { currentTime } = timeRef.current
    const remaining = duration > 0 ? duration - currentTime : Infinity
    const ended = !isPlaying && !isLoading && playedUidRef.current === cur.uid && currentTime === 0
    return remaining <= LEAD_SECONDS || ended
  }, [])

  const tryAdvance = useCallback(async () => {
    if (!shouldAdvance()) return
    const cur = playerRef.current.current
    if (cur) requestedForRef.current = cur.uid
    const ok = await advance(cur ? 'append' : 'start')
    // Cola vacía: permitir reintentar en el siguiente sondeo
    if (!ok) requestedForRef.current = null
  }, [advance, shouldAdvance])

  // Marcar qué canción llegó a sonar
  const isPlaying = player.playback.isPlaying
  const currentUid = player.current?.uid ?? null
  useEffect(() => {
    if (isPlaying && currentUid) playedUidRef.current = currentUid
  }, [isPlaying, currentUid])

  // Comprobar el auto-avance al ritmo del progreso de la canción
  const remainingBucket = player.playback.duration > 0 ? Math.floor(player.playback.duration - time.currentTime) : -1
  useEffect(() => {
    if (!autoplay) return
    tryAdvance()
  }, [autoplay, remainingBucket, isPlaying, currentUid, tryAdvance])

  // Sondeo de la fiesta (más espaciado con la pestaña oculta; sigue para que el auto-avance no se pare)
  useEffect(() => {
    if (!party?.code) return
    let timer = 0
    const tick = async () => {
      await refresh()
      if (autoplayRef.current) await tryAdvance()
      timer = window.setTimeout(tick, document.hidden ? POLL_HIDDEN_MS : POLL_MS)
    }
    timer = window.setTimeout(tick, POLL_MS)
    const onVisible = () => {
      if (document.hidden) return
      window.clearTimeout(timer)
      tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [party?.code, refresh, tryAdvance])

  const create = useCallback(async (input: CreatePartyInput) => {
    const p = await createParty(input)
    setParty(p)
    return p
  }, [])

  const startAutoplay = useCallback(async () => {
    const p = partyRef.current
    if (!p) return
    setAutoplay(true)
    autoplayRef.current = true
    writeAutoplay(p.code)
    requestedForRef.current = null
    const ok = await advance('start')
    if (!ok) toast(t('host.waitingForTracks'), 'info')
    else toast(t('host.autoplayOn'), 'success')
  }, [advance, t])

  const stopAutoplay = useCallback(() => {
    setAutoplay(false)
    autoplayRef.current = false
    writeAutoplay(null)
  }, [])

  const end = useCallback(async () => {
    const p = partyRef.current
    if (!p) return
    await endParty(p.code)
    stopAutoplay()
    setParty(null)
  }, [stopAutoplay])

  const remove = useCallback(async (itemId: string) => {
    const p = partyRef.current
    if (!p) return
    setParty({ ...p, queue: p.queue.filter((i) => i.id !== itemId) })
    try {
      await removePartyItem(p.code, itemId)
    } catch (e) {
      toast(getErrorMessage(e, t('errors.remove')), 'error')
    }
    refresh()
  }, [refresh, t])

  const value = useMemo<PartyHostApi>(() => ({
    supported, party, loading, autoplay, create, refresh, startAutoplay, stopAutoplay, end, remove,
  }), [supported, party, loading, autoplay, create, refresh, startAutoplay, stopAutoplay, end, remove])

  return <PartyContext.Provider value={value}>{children}</PartyContext.Provider>
}
