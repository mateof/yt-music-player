/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Web pública del frontend para los enlaces de invitación (por defecto GitHub Pages) */
  readonly VITE_PUBLIC_WEB_URL?: string
}


// Atributos HTML recientes que @types/react 18 aún no conoce
declare module 'react' {
  interface HTMLAttributes<T> {
    popover?: 'auto' | 'manual' | 'hint' | ''
  }
  interface ButtonHTMLAttributes<T> {
    popovertarget?: string
    popovertargetaction?: 'toggle' | 'show' | 'hide'
  }
  interface DialogHTMLAttributes<T> {
    closedby?: 'any' | 'closerequest' | 'none'
  }
}

declare global {
  const __APP_VERSION__: string
  interface Document {
    ariaNotify?: (message: string, options?: { priority?: 'normal' | 'high' }) => void
  }
}

export {}
