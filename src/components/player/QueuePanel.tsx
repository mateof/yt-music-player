import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, GripVertical, Infinity as InfinityIcon, ListMusic, Save, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePlayer } from '../../player/PlayerContext'
import * as Q from '../../player/queue'
import { getLocalCoverUrl } from '../../services/api'
import { Cover, EmptyState, MenuItem, MenuSeparator, Switch } from '../../ui/primitives'
import { usePlaybackPrefs } from '../../features/playback/prefs'
import { useApp } from '../../context/AppContext'
import { EqBars, SongActionsMenu, SongDuration } from '../music'
import { useHold } from '../../ui/useHold'

/**
 * Cola de reproducción: reordenar con asa (puntero) o botones subir/bajar (teclado y lector de pantalla),
 * quitar, vaciar y guardar como playlist. Cada canción tiene su menú ⋯ (añadir a una playlist, me gusta…),
 * que en móvil también se abre manteniendo pulsada la fila.
 */
export function QueuePanel({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation('player')
  const player = usePlayer()
  const app = useApp()
  const { queue } = player
  const listRef = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<{ from: number; over: number; pointerId: number; offsetY: number; y: number } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [prefs, setPrefs] = usePlaybackPrefs()
  useScrollToCurrent(listRef, queue.pos)

  const say = (msg: string) => {
    setAnnounce('')
    window.setTimeout(() => setAnnounce(msg), 120)
  }

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= queue.items.length || from === to) return
    const title = Q.itemTitle(queue.items[from])
    player.move(from, to)
    say(t('queue.moved', { title, position: to + 1, total: queue.items.length }))
  }

  // Destino a partir de los puntos medios del layout (no del event.target)
  const findDrop = (clientY: number): number => {
    const list = listRef.current
    if (!list) return 0
    const rows = Array.from(list.querySelectorAll<HTMLElement>(':scope > li[data-row]'))
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect()
      if (clientY < r.top + r.height / 2) return i
    }
    return rows.length
  }

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>, index: number) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = (e.currentTarget.closest('li') as HTMLElement).getBoundingClientRect()
    setDrag({ from: index, over: index, pointerId: e.pointerId, offsetY: e.clientY - row.top, y: e.clientY })
    document.documentElement.classList.add('dragging')
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    setDrag({ ...drag, over: findDrop(e.clientY), y: e.clientY })
  }
  const endDrag = (e: React.PointerEvent, cancel = false) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    document.documentElement.classList.remove('dragging')
    if (!cancel) moveItem(drag.from, drag.over > drag.from ? drag.over - 1 : drag.over)
    setDrag(null)
  }

  if (queue.items.length === 0) {
    return <EmptyState icon={<ListMusic />} title={t('queue.emptyTitle')}>{t('queue.emptyBody')}</EmptyState>
  }

  const remoteIds = queue.items.filter((i) => i.kind === 'remote').map((i) => (i.kind === 'remote' ? i.song.videoId : ''))

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2 pb-3">
        <h2 className="font-display font-bold text-lg flex-1">{t('tabs.queue')} <span className="text-sm font-normal text-muted">· {queue.items.length}</span></h2>
        {remoteIds.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => app.setSaveQueueOpen(true)}>
            <Save className="size-4" aria-hidden /> {t('queue.save')}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { player.clearUpcoming(); say(t('queue.cleared')) }}>
          <Trash2 className="size-4" aria-hidden /> {t('queue.clear')}
        </button>
        {onClose && (
          <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label={t('queue.close')}><X className="size-4" aria-hidden /></button>
        )}
      </div>
      <div className="-mt-2 mb-1 border-b border-line/40">
        <Switch
          checked={prefs.autoplay}
          onChange={(v) => setPrefs({ autoplay: v })}
          label={<span className="inline-flex items-center gap-1.5"><InfinityIcon className="size-4 text-accent" aria-hidden /> {t('queue.autoplay')}</span>}
          description={queue.repeat === 'off' ? t('queue.autoplayHint') : t('queue.autoplayRepeat')}
        />
      </div>
      <p className="sr-only" aria-live="polite">{announce}</p>
      <ol ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 pr-1" aria-label={t('queue.listLabel')} onPointerMove={onPointerMove} onPointerUp={(e) => endDrag(e)} onPointerCancel={(e) => endDrag(e, true)}>
        {queue.items.map((item, i) => {
          const isCurrent = i === queue.pos
          const isDragged = drag?.from === i
          const noop = !drag || drag.over === drag.from || drag.over === drag.from + 1
          const showMarkerBefore = !noop && drag!.over === i
          const showMarkerAfter = !noop && drag!.over === queue.items.length && i === queue.items.length - 1
          const title = Q.itemTitle(item)
          const thumb = item.kind === 'remote' ? item.song.thumbnail : item.track.hasCover ? getLocalCoverUrl(item.playlist, item.track.filename) : null
          const prev = queue.items[i - 1]
          const firstAuto = item.kind === 'remote' && !!item.auto && !(prev?.kind === 'remote' && prev.auto)
          return (
            <Fragment key={item.uid}>
            {firstAuto && (
              <li className="flex items-center gap-2 px-2 pt-3 pb-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                <InfinityIcon className="size-3.5 text-accent" aria-hidden /> {t('queue.autoplaySection')}
              </li>
            )}
            <li
              data-row
              className={`group relative flex items-center gap-2 rounded-xl p-1.5 ${isCurrent ? 'bg-accent/12' : 'hover:bg-surface2/80'} ${isDragged ? 'z-10 scale-[1.02] shadow-lift bg-elevated opacity-90' : ''} ${i < queue.pos ? 'opacity-55' : ''} has-[.handle:focus-visible]:ring-2 has-[.handle:focus-visible]:ring-accent`}
            >
              {showMarkerBefore && <span className="absolute -top-0.5 left-2 right-2 h-0.5 rounded-full bg-accent" aria-hidden />}
              {showMarkerAfter && <span className="absolute -bottom-0.5 left-2 right-2 h-0.5 rounded-full bg-accent" aria-hidden />}
              <button
                type="button"
                data-no-swipe
                className="handle icon-btn icon-btn-sm cursor-grab touch-none select-none opacity-60 group-hover:opacity-100"
                style={{ WebkitUserSelect: 'none' }}
                aria-label={t('queue.reorder', { title })}
                onPointerDown={(e) => onPointerDown(e, i)}
                onKeyDown={(e) => {
                  if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); moveItem(i, i - 1) }
                  if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); moveItem(i, i + 1) }
                }}
              >
                <GripVertical className="size-4" aria-hidden />
              </button>
              <RowButton hasMenu={item.kind === 'remote'} onClick={() => player.jumpTo(i)} current={isCurrent}>
                <Cover src={thumb} size={40} rounded="rounded-lg" className="queue-cover size-10" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-semibold ${isCurrent ? 'text-accent' : 'text-fg'}`}>{title}</span>
                  <span className="block truncate text-xs text-muted">{Q.itemSubtitle(item)}</span>
                </span>
                {isCurrent ? <EqBars playing={player.playback.isPlaying} /> : (
                  <SongDuration
                    song={item.kind === 'remote' ? item.song : { videoId: '', duration: null, durationSeconds: item.track.durationSeconds ?? 0 }}
                    className="shrink-0 text-xs text-subtle"
                  />
                )}
              </RowButton>
              <div className="flex items-center">
                <span className="flex items-center reveal [@media(hover:none)]:hidden">
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => moveItem(i, i - 1)} disabled={i === 0} aria-label={t('queue.moveUp', { title })}><ArrowUp className="size-4" aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => moveItem(i, i + 1)} disabled={i === queue.items.length - 1} aria-label={t('queue.moveDown', { title })}><ArrowDown className="size-4" aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => { player.removeAt(i); say(t('queue.removed', { title })) }} aria-label={t('queue.remove', { title })}><X className="size-4" aria-hidden /></button>
                </span>
                {item.kind === 'remote' ? (
                  <span data-queue-menu className="contents">
                    <SongActionsMenu
                      song={item.song}
                      inQueue
                      label={t('queue.more', { title })}
                      extra={(close) => (
                        <>
                          <MenuSeparator />
                          {i > 0 && <MenuItem icon={<ArrowUp />} onClick={() => { close(); moveItem(i, i - 1) }}>{t('queue.menuUp')}</MenuItem>}
                          {i < queue.items.length - 1 && <MenuItem icon={<ArrowDown />} onClick={() => { close(); moveItem(i, i + 1) }}>{t('queue.menuDown')}</MenuItem>}
                          <MenuItem icon={<X />} danger onClick={() => { close(); player.removeAt(i); say(t('queue.removed', { title })) }}>{t('queue.menuRemove')}</MenuItem>
                        </>
                      )}
                    />
                  </span>
                ) : (
                  <button type="button" className="icon-btn icon-btn-sm hidden [@media(hover:none)]:inline-flex" onClick={() => { player.removeAt(i); say(t('queue.removed', { title })) }} aria-label={t('queue.remove', { title })}><X className="size-4" aria-hidden /></button>
                )}
              </div>
            </li>
            </Fragment>
          )
        })}
      </ol>
    </div>
  )
}

/** Fila pulsable: reproduce al tocar y, si la canción tiene menú, mantenerla pulsada lo abre (móvil). */
function RowButton({ hasMenu, onClick, current, children }: { hasMenu: boolean; onClick: () => void; current: boolean; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null)
  // Se abre al soltar: abrirlo con el dedo aún pulsado haría que el navegador lo cerrase al levantarlo
  const openMenu = () => window.setTimeout(() => {
    ref.current?.closest('li')?.querySelector<HTMLButtonElement>('[data-queue-menu] [aria-haspopup]')?.click()
  }, 0)
  const hold = useHold<HTMLButtonElement>(hasMenu ? () => {} : null, openMenu)
  return (
    <button ref={ref} type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onClick} aria-current={current ? 'true' : undefined} {...hold}>
      {children}
    </button>
  )
}

/**
 * Al mostrarse la cola (al abrirla o al llegar a su pestaña), la lista se coloca en la canción que suena.
 * El panel puede montarse oculto (reproductor cerrado): se espera a que la lista tenga altura.
 * Después no se mueve sola, para no pelear con el scroll del usuario.
 */
function useScrollToCurrent(listRef: React.RefObject<HTMLOListElement | null>, pos: number) {
  const posRef = useRef(pos)
  posRef.current = pos

  const center = () => {
    const list = listRef.current
    const row = list?.querySelectorAll<HTMLElement>(':scope > li[data-row]')[posRef.current]
    if (!list || !row || !list.clientHeight) return false
    const l = list.getBoundingClientRect()
    const r = row.getBoundingClientRect()
    list.scrollTop += r.top - l.top - (list.clientHeight - r.height) / 2
    return true
  }

  useLayoutEffect(() => {
    center()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver === 'undefined') return
    let visible = list.clientHeight > 0
    const observer = new ResizeObserver(() => {
      const now = list.clientHeight > 0
      if (now && !visible) center()
      visible = now
    })
    observer.observe(list)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
