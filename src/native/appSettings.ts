/** Ficha de la app en los ajustes de Android (para activar un permiso que se denegó). */
import { registerPlugin } from '@capacitor/core'

const AppSettings = registerPlugin<{ open(): Promise<void> }>('AppSettings')

export function openAppSettings(): Promise<void> {
  return AppSettings.open()
}
