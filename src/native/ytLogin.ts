/**
 * Login de YouTube Music en la app Android sin copiar cookies.
 *
 * El plugin nativo YtLogin (android/app/src/main/java/.../ytlogin) abre una WebView propia en
 * accounts.google.com → music.youtube.com; cuando hay cookie SAPISID / __Secure-3PAPISID lee
 * CookieManager.getCookie("https://music.youtube.com") (incluye HttpOnly) y la devuelve aquí.
 * Después se envía al servidor exactamente como la extensión "YT Music Player Connect":
 * POST /api/auth/login con {"headers_raw": "<cookies>"} y X-API-Key si hay token.
 */
import { registerPlugin } from '@capacitor/core'
import { getErrorMessage, login } from '../services/api'
import { isNativeApp } from './platform'
import i18n from '../i18n'

export interface YtLoginOptions {
  /** URL inicial (https, google.com / youtube.com). */
  url?: string
  /** Borrar cookies y datos del WebView de login al terminar (por defecto: capacitor.config → YtLogin.clearCookiesAfterLogin, true). */
  clearCookies?: boolean
  /** Borrar cookies antes de empezar (por defecto igual que clearCookies). */
  freshSession?: boolean
}

export interface YtLoginResult {
  /** Cadena "nombre=valor; ..." de music.youtube.com. No registrar nunca. */
  cookies: string
  userAgent: string
}

interface YtLoginPlugin {
  login(options?: YtLoginOptions): Promise<YtLoginResult>
}

const YtLogin = registerPlugin<YtLoginPlugin>('YtLogin')

export const isGoogleLoginAvailable = (): boolean => isNativeApp()

/**
 * Fallo: `cancelled` (cerró la ventana), `blocked` (Google no deja iniciar sesión en la ventana de la app),
 * `native` (no se llegó a tener la sesión: cancelado, bloqueado u otro error del login; útil para ofrecer alternativas).
 */
export type GoogleLoginOutcome = { ok: true; message: string } | { ok: false; cancelled: boolean; blocked: boolean; native: boolean; message: string }

/** Abre el login de Google y envía la sesión al servidor configurado. */
export async function loginWithGoogle(options?: YtLoginOptions): Promise<GoogleLoginOutcome> {
  let cookies: string
  try {
    cookies = (await YtLogin.login(options)).cookies
  } catch (e) {
    const code = (e as { code?: string })?.code
    if (code === 'CANCELLED') return { ok: false, cancelled: true, blocked: false, native: true, message: i18n.t('dialogs:login.googleCancelled') }
    if (code === 'BLOCKED') return { ok: false, cancelled: false, blocked: true, native: true, message: i18n.t('dialogs:login.googleBlocked') }
    return { ok: false, cancelled: false, blocked: false, native: true, message: getErrorMessage(e, i18n.t('dialogs:login.googleError')) }
  }
  try {
    const r = await login(cookies)
    return { ok: true, message: r.message || i18n.t('dialogs:login.googleSaved') }
  } catch (e) {
    return { ok: false, cancelled: false, blocked: false, native: false, message: getErrorMessage(e, i18n.t('dialogs:login.googleRejected')) }
  }
}
