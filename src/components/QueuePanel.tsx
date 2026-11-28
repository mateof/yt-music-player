import { usePlayer } from '../player/PlayerContext'
import { itemSubtitle, itemTitle } from '../player/queue'

/** Panel de cola: muestra el orden de reproducción y permite saltar, reordenar y quitar. */
export function QueuePanel() {
  const player = usePlayer()
  const { items, pos } = player.queue

  if (items.length === 0) {
    return <p className="text-center text-gray-500 py-8">La cola esta vacia</p>
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-2 px-1">
        <p className="text-sm text-gray-400">
          {items.length} en cola{player.queue.shuffle && ' · aleatorio'}
        </p>
        {items.length > 1 && (
          <button onClick={player.clearUpcoming} className="text-sm text-gray-400 hover:text-white">
            Vaciar cola
          </button>
        )}
      </div>
      <ol className="space-y-1 overflow-y-auto min-h-0 flex-1">
        {items.map((item, i) => {
          const isCurrent = i === pos
          const thumb = item.kind === 'remote' ? item.song.thumbnail : null
          return (
            <li
              key={item.uid}
              className={`flex items-center gap-3 p-2 rounded-lg ${isCurrent ? 'bg-gray-700/70' : 'hover:bg-gray-800'} ${i < pos ? 'opacity-50' : ''}`}
            >
              <button onClick={() => player.jumpTo(i)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                {thumb ? (
                  <img src={thumb} alt="" loading="lazy" className="w-10 h-10 rounded object-cover flex-shrink-0" />
                ) : (
                  <div className={`w-10 h-10 rounded flex-shrink-0 ${item.kind === 'local' ? 'bg-green-800' : 'bg-gray-700'}`} />
                )}
                <div className="min-w-0">
                  <p className={`text-sm truncate ${isCurrent ? 'text-red-400 font-medium' : 'text-white'}`}>{itemTitle(item)}</p>
                  <p className="text-xs text-gray-500 truncate">{itemSubtitle(item)}</p>
                </div>
              </button>
              <div className="flex items-center flex-shrink-0">
                <IconButton label="Subir" disabled={i === 0} onClick={() => player.move(i, i - 1)}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                </IconButton>
                <IconButton label="Bajar" disabled={i === items.length - 1} onClick={() => player.move(i, i + 1)}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </IconButton>
                <IconButton label="Quitar de la cola" onClick={() => player.removeAt(i)}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </IconButton>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function IconButton({ label, onClick, disabled = false, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="p-1.5 text-gray-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">{children}</svg>
    </button>
  )
}
