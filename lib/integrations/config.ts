/**
 * Configuración de las integraciones de videollamada. Todo depende de variables
 * de entorno del SERVIDOR: si faltan, la integración aparece como "sin configurar"
 * y el panel funciona igual que sin ella.
 */
import { interpolate, type Vars } from '@/lib/i18n/core'

export type VideoProvider = 'zoom' | 'google_meet'

export const VIDEO_PROVIDERS: VideoProvider[] = ['zoom', 'google_meet']

export const PROVIDER_LABEL: Record<VideoProvider, string> = {
  zoom: 'Zoom',
  google_meet: 'Google Meet',
}

/** Segmento de URL de cada proveedor (/admin/integraciones/<slug>/…). */
export const PROVIDER_SLUG: Record<VideoProvider, string> = { zoom: 'zoom', google_meet: 'google' }

export function providerFromSlug(slug: string): VideoProvider | null {
  return slug === 'zoom' ? 'zoom' : slug === 'google' ? 'google_meet' : null
}

type Env = Record<string, string | undefined>

const REQUIRED: Record<VideoProvider, string[]> = {
  zoom: ['ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_WEBHOOK_SECRET_TOKEN'],
  google_meet: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
}
/** Comunes a cualquier integración: cifrado de tokens y acceso de servidor. */
const COMMON = ['VIDEO_TOKEN_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SITE_URL']

/** 32 bytes en base64 (44 caracteres con «=», o 43 sin él). */
const TOKEN_KEY_RE = /^[A-Za-z0-9+/]{43}=?$/

/** VIDEO_TOKEN_KEY sirve para cifrar (si no, los tokens no se pueden guardar). */
export function isValidTokenKey(key: string | undefined): key is string {
  return !!key && TOKEN_KEY_RE.test(key.trim())
}

/** Variables que faltan o no valen (una VIDEO_TOKEN_KEY mal formada cuenta como que falta). */
export function missingEnv(provider: VideoProvider, env: Env = process.env): string[] {
  return [...COMMON, ...REQUIRED[provider]].filter((k) => (k === 'VIDEO_TOKEN_KEY' ? !isValidTokenKey(env[k]) : !env[k]))
}

export function providerCredentials(provider: VideoProvider, env: Env = process.env) {
  if (missingEnv(provider, env).length) return null
  return provider === 'zoom'
    ? { clientId: env.ZOOM_CLIENT_ID!, clientSecret: env.ZOOM_CLIENT_SECRET!, webhookSecret: env.ZOOM_WEBHOOK_SECRET_TOKEN! }
    : { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, webhookSecret: null }
}

export function redirectUri(provider: VideoProvider, siteUrl: string) {
  return `${siteUrl.replace(/\/$/, '')}/admin/integraciones/${PROVIDER_SLUG[provider]}/callback`
}

/** Tokens OAuth tal y como se guardan (cifrados) en video_credentials. */
export type OAuthTokens = {
  accessToken: string
  refreshToken: string | null
  /** Milisegundos desde epoch. */
  expiresAt: number
}

export class IntegrationError extends Error {
  /** Texto en español con {variables}: clave de traducción (ver integrationErrorMessage). */
  readonly key: string
  constructor(
    message: string,
    readonly code: 'not_configured' | 'not_connected' | 'reconnect' | 'provider_error' = 'provider_error',
    readonly vars?: Vars,
  ) {
    super(interpolate(message, vars))
    this.key = message
  }
}
