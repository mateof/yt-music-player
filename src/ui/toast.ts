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
}

type Listener = (items: ToastItem[]) => void

let items: ToastItem[] = []
let history: ToastItem[] = []
let nextId = 1
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((l) => l(items))
}

export function toast(message: string, kind: ToastKind = 'info', opts: { timeout?: number; action?: ToastItem['action'] } = {}): number {
  const item: ToastItem = {
    id: nextId++,
    message,
    kind,
    // Los errores se quedan más tiempo; el usuario puede cerrarlos antes
    timeout: opts.timeout ?? (kind === 'error' ? 9000 : 5000),
    action: opts.action,
    createdAt: Date.now(),
  }
  items = [...items.slice(-3), item]
  history = [item, ...history].slice(0, 30)
  emit()
  return item.id
}

export function dismissToast(id: number): void {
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
