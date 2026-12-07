import 'server-only'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { VideoProvider } from './config'

/** Videollamadas o Google Calendar (cada flujo comprueba el suyo). */
type Flow = VideoProvider | 'google_calendar'

/** Cookie de un solo uso que protege el viaje de ida y vuelta de OAuth (CSRF). */
export const STATE_COOKIE = 'video_oauth_state'
export const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/admin/integraciones',
  maxAge: 600,
}

export function newState(provider: Flow) {
  return `${provider}.${randomBytes(24).toString('base64url')}`
}

export function stateMatches(cookieValue: string | undefined, received: string | null, provider: Flow) {
  if (!cookieValue || !received || !cookieValue.startsWith(`${provider}.`)) return false
  const a = Buffer.from(cookieValue)
  const b = Buffer.from(received)
  return a.length === b.length && timingSafeEqual(a, b)
}
