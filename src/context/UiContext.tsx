import { createContext, useContext } from 'react'
import { Song } from '../services/api'

export interface UiApi {
  isAuthenticated: boolean
  requestLogin: () => void
  openAddToPlaylist: (song: Song) => void
  notify: (message: string, kind?: 'info' | 'error' | 'success') => void
}

export const UiContext = createContext<UiApi | null>(null)

export function useUi(): UiApi {
  const ctx = useContext(UiContext)
  if (!ctx) throw new Error('useUi debe usarse dentro de <UiContext.Provider>')
  return ctx
}
