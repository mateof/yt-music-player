/** Almacén global de notificaciones (toasts), usable fuera de React. */

export type ToastKind = 'info' | 'error' | 'success'

export interface ToastItem {
  id: number
  message: string
  kind: ToastKind
  /** ms hasta cerrarse solo; 0 = persistente hasta cerrarlo. */
  timeout: number
  action?: { label: string; onClick: () => void }
  createdAt: number
  /** Veces que ha llegado el mismo aviso mientras se mostraba (se agrupan en uno) */
  count: number
}

type Listener = (items: ToastItem[]) => void

let items: ToastItem[] = []
let history: ToastItem[] = []
let nextId = 1
const listeners = new Set<Listener>()
// Errores que el usuario acaba de cerrar: no vuelven a salir durante un rato (p. ej. el mismo fallo
// en cada petición mientras falta el token), aunque quedan en el historial
const MUTE_MS = 60_000
const muted = new Map<string, number>()

function emit(): void {
  listeners.forEach((l) => l(items))
}

export function toast(message: string, kind: ToastKind = 'info', opts: { timeout?: number; action?: ToastItem['action'] } = {}): number {
  // El mismo aviso ya a la vista: se agrupa (×N) y vuelve a contar su tiempo, en vez de apilar otro
  const same = items.find((t) => t.message === message && t.kind === kind)
  if (same) {
    items = items.map((t) => (t === same ? { ...t, count: t.count + 1, createdAt: Date.now(), action: opts.action ?? t.action } : t))
    emit()
    return same.id
  }
  const mutedUntil = muted.get(message)
  const isMuted = kind === 'error' && mutedUntil !== undefined && mutedUntil > Date.now()
  const item: ToastItem = {
    id: nextId++,
    message,
    kind,
    // Los errores se quedan más tiempo; el usuario puede cerrarlos antes
    timeout: opts.timeout ?? (kind === 'error' ? 9000 : 5000),
    action: opts.action,
    createdAt: Date.now(),
    count: 1,
  }
  history = [item, ...history].slice(0, 30)
  if (isMuted) return item.id
  items = [...items.slice(-3), item]
  emit()
  return item.id
}

/** `byUser`: lo ha cerrado el usuario (si es un error, no se repite durante un rato). */
export function dismissToast(id: number, byUser = false): void {
  const item = items.find((t) => t.id === id)
  if (byUser && item?.kind === 'error') {
    const now = Date.now()
    for (const [m, until] of muted) if (until <= now) muted.delete(m)
    muted.set(item.message, now + MUTE_MS)
  }
  items = items.filter((t) => t.id !== id)
  emit()
}

export function subscribeToasts(l: Listener): () => void {
  listeners.add(l)
  l(items)
  return () => listeners.delete(l)
}

/** Últimos mensajes (para poder consultarlos si se cerraron). */
export function getToastHistory(): ToastItem[] {
  return history
}
