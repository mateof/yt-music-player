import { useEffect, useRef, useState } from 'react'
import { LikeStatus, getDownloadUrl, getLocalDownloadUrl, rateSong, triggerDownload } from '../services/api'
import { usePlayer } from '../player/PlayerContext'
import { itemSubtitle, itemTitle } from '../player/queue'
import { useUi } from '../context/UiContext'
import { QueuePanel } from './QueuePanel'
import { LyricsPanel } from './LyricsPanel'
import { Spinner } from './Spinner'

function formatTime(seconds: number): string {
  if (isNaN(seconds) || !isFinite(seconds) || seconds < 0) return '0:00'
  const h = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  const s = secs.toString().padStart(2, '0')
  return h > 0 ? `${h}:${mins.toString().padStart(2, '0')}:${s}` : `${mins}:${s}`
}

type FullTab = 'cover' | 'queue' | 'lyrics'

export function Player() {
  const player = usePlayer()
  const ui = useUi()
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [tab, setTab] = useState<FullTab>('cover')
  const [showQueue, setShowQueue] = useState(false)

  const { current, playback } = player
  const isLocal = current?.kind === 'local'
  const accent = isLocal ? 'green' : 'red'
  const accentCls = isLocal ? 'accent-green-500' : 'accent-red-500'
  const activeCls = isLocal ? 'text-green-400' : 'text-red-400'

  // Cerrar pantalla completa con Escape
  useEffect(() => {
    if (!isFullscreen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsFullscreen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen])

  if (!current) {
    return (
      <div className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 p-4 z-40">
        <div className="max-w-3xl mx-auto text-center text-gray-500">
          Selecciona una cancion para reproducir
        </div>
      </div>
    )
  }

  const title = itemTitle(current)
  const subtitle = itemSubtitle(current)
  const thumbnail = current.kind === 'remote' ? current.song.thumbnail : null
  const volumeShown = playback.muted ? 0 : playback.volume

  const handleDownload = () => {
    if (current.kind === 'local') {
      triggerDownload(getLocalDownloadUrl(current.playlist, current.track.filename), current.track.filename)
    } else {
      triggerDownload(getDownloadUrl(current.song.videoId))
      ui.notify('Preparando MP3... la descarga empezara en unos segundos', 'info')
    }
  }

  const handleRadio = async () => {
    if (current.kind !== 'remote') return
    try {
      await player.startRadio(current.song)
      ui.notify('Radio iniciada: canciones similares añadidas a la cola', 'success')
    } catch {
      ui.notify('No se pudo iniciar la radio', 'error')
    }
  }

  const playPauseButton = (size: 'sm' | 'lg') => (
    <button
      onClick={player.togglePlay}
      aria-label={playback.isPlaying ? 'Pausar' : 'Reproducir'}
      className={`${size === 'lg' ? 'w-16 h-16' : 'w-10 h-10 sm:w-12 sm:h-12'} rounded-full flex items-center justify-center hover:scale-105 transition-transform ${
        isLocal ? 'bg-green-500' : 'bg-white'
      }`}
    >
      {playback.isLoading ? (
        <Spinner className={`${size === 'lg' ? 'h-8 w-8' : 'h-5 w-5 sm:h-6 sm:w-6'} text-gray-900`} />
      ) : playback.isPlaying ? (
        <svg className={`${size === 'lg' ? 'w-8 h-8' : 'w-5 h-5 sm:w-6 sm:h-6'} text-gray-900`} fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
        </svg>
      ) : (
        <svg className={`${size === 'lg' ? 'w-8 h-8 ml-1' : 'w-5 h-5 sm:w-6 sm:h-6 ml-0.5'} text-gray-900`} fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      )}
    </button>
  )

  const prevButton = (cls: string, icon: string) => (
    <button onClick={player.previous} disabled={!player.hasPrevious} aria-label="Anterior" className={`${cls} text-white hover:text-gray-300 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors`}>
      <svg className={icon} fill="currentColor" viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" /></svg>
    </button>
  )

  const nextButton = (cls: string, icon: string) => (
    <button onClick={player.next} disabled={!player.hasNext} aria-label="Siguiente" className={`${cls} text-white hover:text-gray-300 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors`}>
      <svg className={icon} fill="currentColor" viewBox="0 0 24 24"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" /></svg>
    </button>
  )

  const volumeControl = (width: string) => (
    <div className="flex items-center gap-2">
      <button onClick={player.toggleMute} aria-label={playback.muted ? 'Activar sonido' : 'Silenciar'} className="text-gray-400 hover:text-white">
        {volumeShown === 0 ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        )}
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={volumeShown}
        onChange={(e) => player.setVolume(parseFloat(e.target.value))}
        aria-label="Volumen"
        className={`${width} ${accentCls}`}
      />
    </div>
  )

  const progressBar = (big: boolean) => (
    <input
      type="range"
      min="0"
      max={isFinite(playback.duration) && playback.duration > 0 ? playback.duration : 100}
      step="any"
      value={Math.min(playback.currentTime, isFinite(playback.duration) && playback.duration > 0 ? playback.duration : 100)}
      onChange={(e) => player.seek(parseFloat(e.target.value))}
      aria-label="Progreso"
      className={`${big ? 'w-full h-2 rounded-lg appearance-none cursor-pointer' : 'flex-1 h-1'} ${accentCls}`}
    />
  )

  // ---------- Pantalla completa ----------
  if (isFullscreen) {
    return (
      <div className="fixed inset-0 bg-gradient-to-b from-gray-800 to-gray-900 z-50 flex flex-col">
        <div className="flex items-center justify-between p-4">
          <button onClick={() => setIsFullscreen(false)} aria-label="Cerrar" className="p-2 text-gray-400 hover:text-white transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div className="flex gap-1 bg-gray-900/60 rounded-full p-1 text-sm">
            {(['cover', 'queue', 'lyrics'] as FullTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1 rounded-full ${tab === t ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}
              >
                {t === 'cover' ? 'Reproduciendo' : t === 'queue' ? 'Cola' : 'Letra'}
              </button>
            ))}
          </div>
          <button onClick={handleDownload} aria-label="Descargar" title="Descargar" className="p-2 text-gray-400 hover:text-white transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
        </div>

        <div className="flex-1 min-h-0 px-4 sm:px-8 max-w-2xl w-full mx-auto">
          {tab === 'cover' && (
            <div className="h-full flex items-center justify-center">
              {thumbnail ? (
                <img src={thumbnail} alt={title} className="w-64 h-64 sm:w-80 sm:h-80 object-cover rounded-lg shadow-2xl" />
              ) : (
                <div className={`w-64 h-64 sm:w-80 sm:h-80 rounded-lg shadow-2xl flex items-center justify-center bg-gradient-to-br ${isLocal ? 'from-green-600 to-green-800' : 'from-red-600 to-red-800'}`}>
                  <svg className="w-24 h-24 text-white/80" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
                  </svg>
                </div>
              )}
            </div>
          )}
          {tab === 'queue' && <QueuePanel />}
          {tab === 'lyrics' && <LyricsPanel />}
        </div>

        <div className="p-6 pb-8 max-w-2xl w-full mx-auto">
          {playback.error && <div className="text-red-500 text-sm text-center mb-4">{playback.error}</div>}
          {!playback.error && playback.isLoading && (
            <div className="text-gray-400 text-sm text-center mb-4 animate-pulse">
              Preparando audio… {!isLocal && 'la primera reproduccion de una cancion puede tardar hasta 30 s'}
            </div>
          )}

          <div className="flex items-center gap-3 mb-6">
            <div className="flex-1 min-w-0 text-center">
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate">{title}</h2>
              <p className="text-gray-400 truncate">
                {isLocal && <span className="text-green-400 mr-1">[Local]</span>}
                {subtitle}
              </p>
            </div>
          </div>

          <div className="mb-6">
            {progressBar(true)}
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>{formatTime(playback.currentTime)}</span>
              <span>{formatTime(playback.duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-4 sm:gap-6 mb-6">
            <button
              onClick={player.toggleShuffle}
              className={`p-2 transition-colors ${player.queue.shuffle ? activeCls : 'text-gray-400 hover:text-white'}`}
              title={player.queue.shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'}
              aria-pressed={player.queue.shuffle}
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
              </svg>
            </button>
            {prevButton('p-2', 'w-8 h-8')}
            {playPauseButton('lg')}
            {nextButton('p-2', 'w-8 h-8')}
            <RepeatButton activeCls={activeCls} />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4">
            {volumeControl('w-32')}
            {current.kind === 'remote' && ui.isAuthenticated && <LikeButton videoId={current.song.videoId} initial={current.song.likeStatus ?? null} />}
            {current.kind === 'remote' && (
              <button onClick={handleRadio} className="p-2 text-gray-400 hover:text-white" title="Iniciar radio (canciones similares)" aria-label="Iniciar radio">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728m-9.9-2.829a5 5 0 010-7.07m7.072 0a5 5 0 010 7.07M13 12a1 1 0 11-2 0 1 1 0 012 0z" />
                </svg>
              </button>
            )}
            <SleepTimerButton />
          </div>
        </div>
      </div>
    )
  }

  // ---------- Mini reproductor ----------
  return (
    <>
      {showQueue && (
        <div className="fixed bottom-28 right-2 left-2 sm:left-auto sm:w-96 h-[60vh] bg-gray-900 border border-gray-700 rounded-lg shadow-2xl p-3 z-40 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-white font-semibold">Cola de reproduccion</h3>
            <button onClick={() => setShowQueue(false)} aria-label="Cerrar cola" className="text-gray-400 hover:text-white p-1">✕</button>
          </div>
          <div className="flex-1 min-h-0"><QueuePanel /></div>
        </div>
      )}
      <div className={`fixed bottom-0 left-0 right-0 border-t p-3 sm:p-4 z-40 bg-gray-900 ${isLocal ? 'border-green-800' : 'border-gray-800'}`}>
        <div className="max-w-3xl mx-auto">
          {playback.error && <div className="text-red-500 text-sm text-center mb-2">{playback.error}</div>}

          <div className="flex items-center gap-2 sm:gap-4">
            <button onClick={() => { setTab('cover'); setIsFullscreen(true) }} className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 text-left">
              {thumbnail ? (
                <img src={thumbnail} alt={title} className="w-10 h-10 sm:w-12 sm:h-12 object-cover rounded" />
              ) : (
                <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded flex items-center justify-center ${isLocal ? 'bg-green-800' : 'bg-gray-700'}`}>
                  <svg className={`w-5 h-5 sm:w-6 sm:h-6 ${isLocal ? 'text-green-400' : 'text-gray-500'}`} fill="currentColor" viewBox="0 0 20 20">
                    <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
                  </svg>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h4 className="text-sm sm:text-base font-medium text-white truncate">{title}</h4>
                <p className="text-xs sm:text-sm text-gray-400 truncate">
                  {playback.isLoading && !playback.error ? (
                    <span className="animate-pulse">Preparando audio…</span>
                  ) : (
                    <>
                      {isLocal && <span className="text-green-400 mr-1">[Local]</span>}
                      {subtitle}
                    </>
                  )}
                </p>
              </div>
              <svg className="w-5 h-5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
              </svg>
            </button>

            <div className="flex items-center gap-1 sm:gap-2">
              {prevButton('hidden sm:block p-1.5', 'w-5 h-5')}
              {playPauseButton('sm')}
              {nextButton('p-1.5', 'w-5 h-5')}
            </div>

            <div className="hidden md:flex items-center gap-2">
              {volumeControl('w-16')}
              {current.kind === 'remote' && ui.isAuthenticated && <LikeButton videoId={current.song.videoId} initial={current.song.likeStatus ?? null} small />}
            </div>
            <button
              onClick={() => setShowQueue((s) => !s)}
              className={`p-1.5 ${showQueue ? (accent === 'green' ? 'text-green-400' : 'text-red-400') : 'text-gray-400 hover:text-white'}`}
              title="Cola de reproduccion"
              aria-label="Cola de reproduccion"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h7m9-3v6l-4-3 4-3z" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2 mt-2">
            <span className="text-xs text-gray-400 w-10 text-right">{formatTime(playback.currentTime)}</span>
            {progressBar(false)}
            <span className="text-xs text-gray-400 w-10">{formatTime(playback.duration)}</span>
          </div>
        </div>
      </div>
    </>
  )
}

function RepeatButton({ activeCls }: { activeCls: string }) {
  const player = usePlayer()
  const mode = player.queue.repeat
  return (
    <button
      onClick={player.cycleRepeat}
      className={`p-2 transition-colors relative ${mode !== 'off' ? activeCls : 'text-gray-400 hover:text-white'}`}
      title={mode === 'off' ? 'Repetir todo' : mode === 'all' ? 'Repetir una' : 'No repetir'}
      aria-label={`Repetir: ${mode}`}
    >
      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
        <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
      </svg>
      {mode === 'one' && <span className="absolute top-0 right-0 text-[10px] font-bold">1</span>}
    </button>
  )
}

function LikeButton({ videoId, initial, small = false }: { videoId: string; initial: LikeStatus | null; small?: boolean }) {
  const player = usePlayer()
  const ui = useUi()
  const [busy, setBusy] = useState(false)
  const rating = player.ratings[videoId] ?? initial ?? 'INDIFFERENT'
  const liked = rating === 'LIKE'

  const toggle = async () => {
    const next: LikeStatus = liked ? 'INDIFFERENT' : 'LIKE'
    setBusy(true)
    player.setRating(videoId, next)
    try {
      await rateSong(videoId, next)
    } catch {
      player.setRating(videoId, rating)
      ui.notify('No se pudo actualizar "Me gusta"', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`p-2 transition-colors disabled:opacity-50 ${liked ? 'text-red-500' : 'text-gray-400 hover:text-white'}`}
      title={liked ? 'Quitar de "Me gusta"' : 'Me gusta'}
      aria-pressed={liked}
      aria-label="Me gusta"
    >
      <svg className={small ? 'w-4 h-4' : 'w-5 h-5'} fill={liked ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
      </svg>
    </button>
  )
}

function SleepTimerButton() {
  const player = usePlayer()
  const [open, setOpen] = useState(false)
  const [, force] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const t = player.sleepTimer

  // Refrescar la cuenta atrás cada 30s
  useEffect(() => {
    if (t.mode !== 'time') return
    const id = window.setInterval(() => force((n) => n + 1), 30_000)
    return () => window.clearInterval(id)
  }, [t])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const label = t.mode === 'time'
    ? `${Math.max(1, Math.ceil((t.endsAt - Date.now()) / 60_000))} min`
    : t.mode === 'end' ? 'Fin cancion' : null

  const choose = (v: number | 'end' | null) => {
    player.setSleepTimer(v)
    setOpen(false)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`p-2 flex items-center gap-1 text-sm ${t.mode !== 'off' ? 'text-red-400' : 'text-gray-400 hover:text-white'}`}
        title="Temporizador de apagado"
        aria-label="Temporizador de apagado"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
        </svg>
        {label}
      </button>
      {open && (
        <div className="absolute bottom-full mb-2 right-0 w-48 bg-gray-800 border border-gray-700 rounded-lg shadow-xl py-1 text-sm z-50">
          {[15, 30, 45, 60].map((m) => (
            <button key={m} onClick={() => choose(m)} className="w-full text-left px-4 py-2 text-gray-200 hover:bg-gray-700">{m} minutos</button>
          ))}
          <button onClick={() => choose('end')} className="w-full text-left px-4 py-2 text-gray-200 hover:bg-gray-700">Al acabar la cancion</button>
          {t.mode !== 'off' && (
            <button onClick={() => choose(null)} className="w-full text-left px-4 py-2 text-red-400 hover:bg-gray-700">Desactivar</button>
          )}
        </div>
      )}
    </div>
  )
}
