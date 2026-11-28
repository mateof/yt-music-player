import axios from 'axios'
import { createPublicClient, getApi, getApiToken, setApiToken } from './api'

/**
 * Passkeys (WebAuthn) contra el servidor (contrato v1.3.0, §9).
 * - Registro y gestión con el token de API puesto.
 * - Inicio de sesión público: el servidor devuelve un token de sesión que se guarda como token de API.
 * Se usan las API nativas (parse*OptionsFromJSON / toJSON) y, donde faltan, una conversión base64url propia.
 */

export interface PasskeyInfo {
  id: string
  name: string
  created_at: string
  last_used: string | null
}

export interface PasskeyLoginResult {
  token: string
  user: { id: string; name: string; is_admin: boolean }
  expires_at: string
}

/** El token actual es un token de sesión obtenido con passkey (y no un token de usuario). */
const SESSION_TOKEN_KEY = 'yt-music-session-token'

export function isSessionToken(token: string = getApiToken()): boolean {
  if (!token) return false
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) === token
  } catch {
    return false
  }
}

function markSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_TOKEN_KEY, token)
    else localStorage.removeItem(SESSION_TOKEN_KEY)
  } catch {
    // ignorar
  }
}

// ---------------- Soporte del navegador ----------------

export interface PasskeySupport {
  /** Hay WebAuthn y la página es un contexto seguro. */
  webauthn: boolean
  /** Autenticador de plataforma (Windows Hello, Touch ID, Android…). */
  platform: boolean | null
  /** Autorrelleno de passkeys en formularios (mediation: 'conditional'). */
  conditional: boolean | null
}

type PKC = typeof PublicKeyCredential & {
  getClientCapabilities?: () => Promise<Record<string, boolean>>
  parseCreationOptionsFromJSON?: (json: unknown) => PublicKeyCredentialCreationOptions
  parseRequestOptionsFromJSON?: (json: unknown) => PublicKeyCredentialRequestOptions
  signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void>
  isConditionalMediationAvailable?: () => Promise<boolean>
}

function pkc(): PKC | null {
  return typeof window !== 'undefined' && window.PublicKeyCredential ? (window.PublicKeyCredential as PKC) : null
}

export async function getPasskeySupport(): Promise<PasskeySupport> {
  const P = pkc()
  if (!P || !window.isSecureContext || !navigator.credentials) return { webauthn: false, platform: false, conditional: false }
  try {
    if (P.getClientCapabilities) {
      const caps = await P.getClientCapabilities()
      return { webauthn: true, platform: caps.passkeyPlatformAuthenticator ?? caps.userVerifyingPlatformAuthenticator ?? null, conditional: caps.conditionalGet ?? null }
    }
    const [platform, conditional] = await Promise.all([
      P.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => null) ?? null,
      P.isConditionalMediationAvailable?.().catch(() => null) ?? null,
    ])
    return { webauthn: true, platform, conditional }
  } catch {
    return { webauthn: true, platform: null, conditional: null }
  }
}

// ---------------- base64url (alternativa a las API JSON nativas) ----------------

function b64urlToBuffer(value: string): ArrayBuffer {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

function bufferToB64url(buf: ArrayBuffer | ArrayBufferView | null | undefined): string | undefined {
  if (!buf) return undefined
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

type Json = Record<string, unknown>
type DescriptorJson = { id: string; type: string; transports?: string[] }

function parseCreation(json: Json): PublicKeyCredentialCreationOptions {
  const P = pkc()
  if (P?.parseCreationOptionsFromJSON) return P.parseCreationOptionsFromJSON(json)
  const user = json.user as Json
  return {
    ...(json as unknown as PublicKeyCredentialCreationOptions),
    challenge: b64urlToBuffer(json.challenge as string),
    user: { ...(user as unknown as PublicKeyCredentialUserEntity), id: b64urlToBuffer(user.id as string) },
    excludeCredentials: ((json.excludeCredentials as DescriptorJson[] | undefined) ?? []).map((c) => ({ ...c, id: b64urlToBuffer(c.id) }) as PublicKeyCredentialDescriptor),
  }
}

function parseRequest(json: Json): PublicKeyCredentialRequestOptions {
  const P = pkc()
  if (P?.parseRequestOptionsFromJSON) return P.parseRequestOptionsFromJSON(json)
  return {
    ...(json as unknown as PublicKeyCredentialRequestOptions),
    challenge: b64urlToBuffer(json.challenge as string),
    allowCredentials: ((json.allowCredentials as DescriptorJson[] | undefined) ?? []).map((c) => ({ ...c, id: b64urlToBuffer(c.id) }) as PublicKeyCredentialDescriptor),
  }
}

/** credential.toJSON() o su equivalente manual (formato RegistrationResponseJSON / AuthenticationResponseJSON). */
function credentialToJSON(cred: PublicKeyCredential): Json {
  const withJson = cred as PublicKeyCredential & { toJSON?: () => Json }
  if (typeof withJson.toJSON === 'function') {
    try {
      return withJson.toJSON()
    } catch {
      // continuar con la conversión manual
    }
  }
  const r = cred.response as AuthenticatorResponse & Partial<AuthenticatorAttestationResponse & AuthenticatorAssertionResponse>
  const response: Json = { clientDataJSON: bufferToB64url(r.clientDataJSON) }
  if (r.attestationObject) {
    response.attestationObject = bufferToB64url(r.attestationObject)
    response.transports = r.getTransports?.() ?? []
    try {
      response.publicKey = bufferToB64url(r.getPublicKey?.())
      response.publicKeyAlgorithm = r.getPublicKeyAlgorithm?.()
      response.authenticatorData = bufferToB64url(r.getAuthenticatorData?.())
    } catch {
      // opcionales
    }
  } else {
    response.authenticatorData = bufferToB64url(r.authenticatorData)
    response.signature = bufferToB64url(r.signature)
    response.userHandle = r.userHandle ? bufferToB64url(r.userHandle) : null
  }
  return {
    id: cred.id,
    rawId: bufferToB64url(cred.rawId),
    type: cred.type,
    response,
    authenticatorAttachment: (cred as PublicKeyCredential & { authenticatorAttachment?: string | null }).authenticatorAttachment ?? null,
    clientExtensionResults: cred.getClientExtensionResults?.() ?? {},
  }
}

async function signalUnknown(rpId: string | undefined, credentialId: string): Promise<void> {
  const P = pkc()
  if (!rpId || !P?.signalUnknownCredential) return
  try {
    await P.signalUnknownCredential({ rpId, credentialId })
  } catch (e) {
    console.warn('signalUnknownCredential:', e)
  }
}

/** Error de WebAuthn traducible: el código es el nombre del DOMException o 'server'. */
export class PasskeyError extends Error {
  constructor(public code: 'cancelled' | 'exists' | 'security' | 'unsupported' | 'server' | 'unknown', message: string = code) {
    super(message)
  }
}

function mapWebAuthnError(e: unknown): PasskeyError {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError' || name === 'AbortError') return new PasskeyError('cancelled')
  if (name === 'InvalidStateError') return new PasskeyError('exists')
  if (name === 'SecurityError') return new PasskeyError('security')
  if (name === 'NotSupportedError') return new PasskeyError('unsupported')
  return new PasskeyError('unknown', e instanceof Error ? e.message : String(e))
}

// ---------------- Gestión (con token) ----------------

export async function listPasskeys(): Promise<PasskeyInfo[]> {
  const data = (await getApi().get<PasskeyInfo[] | { passkeys: PasskeyInfo[] }>('/api/auth/passkeys')).data
  return Array.isArray(data) ? data : data.passkeys ?? []
}

export async function deletePasskey(id: string): Promise<void> {
  await getApi().delete(`/api/auth/passkeys/${encodeURIComponent(id)}`)
}

/** Crea una passkey para el usuario del token actual. Lanza PasskeyError o el error HTTP del servidor. */
export async function registerPasskey(name: string): Promise<PasskeyInfo> {
  const api = getApi()
  const optionsJson = (await api.post<Json>('/api/auth/passkeys/register/options', { name })).data
  const publicKey = parseCreation(optionsJson)
  let cred: PublicKeyCredential
  try {
    const c = await navigator.credentials.create({ publicKey })
    if (!c) throw new PasskeyError('cancelled')
    cred = c as PublicKeyCredential
  } catch (e) {
    throw e instanceof PasskeyError ? e : mapWebAuthnError(e)
  }
  const credential = credentialToJSON(cred)
  try {
    return (await api.post<PasskeyInfo>('/api/auth/passkeys/register/verify', { credential, name })).data
  } catch (e) {
    // La passkey se creó en el gestor pero el servidor no la acepta: avisar al gestor para que la quite
    await signalUnknown((optionsJson.rp as Json | undefined)?.id as string | undefined, credential.id as string)
    throw e
  }
}

// ---------------- Inicio de sesión (público) ----------------

/** Inicia sesión con una passkey en `serverUrl` y devuelve el token de sesión (sin guardarlo). */
export async function loginWithPasskey(serverUrl: string, signal?: AbortSignal): Promise<PasskeyLoginResult> {
  const client = createPublicClient(serverUrl)
  const { challenge_id: challengeId, ...optionsJson } = (await client.post<Json & { challenge_id: string }>('/api/auth/passkeys/login/options')).data
  const publicKey = parseRequest(optionsJson)
  let cred: PublicKeyCredential
  try {
    const c = await navigator.credentials.get({ publicKey, signal })
    if (!c) throw new PasskeyError('cancelled')
    cred = c as PublicKeyCredential
  } catch (e) {
    throw e instanceof PasskeyError ? e : mapWebAuthnError(e)
  }
  const credential = credentialToJSON(cred)
  try {
    return (await client.post<PasskeyLoginResult>('/api/auth/passkeys/login/verify', { challenge_id: challengeId, credential })).data
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404) {
      await signalUnknown((optionsJson.rpId as string | undefined) ?? publicKey.rpId, credential.id as string)
    }
    throw e
  }
}

/** Guarda el token de sesión devuelto por el servidor como token de API. */
export function storeSessionToken(token: string): void {
  setApiToken(token)
  markSessionToken(token)
}

/** Revoca el token de sesión actual en el servidor y lo borra del navegador. */
export async function logoutSession(): Promise<void> {
  try {
    await getApi().post('/api/auth/session/logout')
  } finally {
    markSessionToken(null)
    setApiToken('')
  }
}

/** Nombre por defecto para una passkey nueva ("Chrome en Windows"). */
export function defaultPasskeyName(): string {
  const ua = navigator.userAgent
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  return [br, os].filter(Boolean).join(' · ') || 'Passkey'
}
