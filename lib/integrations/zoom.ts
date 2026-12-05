import { createHmac, timingSafeEqual } from 'node:crypto'
import { IntegrationError, type OAuthTokens } from './config'

/**
 * Zoom: OAuth de usuario (app "General app" del Marketplace, gestionada por la
 * usuaria), creación de una sala permanente por alumno y lectura de los eventos
 * de entrada/salida que Zoom envía por webhook.
 *
 * Las funciones de red reciben `fetch` para poder probarlas sin red.
 */
const OAUTH = 'https://zoom.us/oauth'
const API = 'https://api.zoom.us/v2'
type Fetch = typeof fetch

export function zoomAuthorizeUrl(clientId: string, redirectUri: string, state: string) {
  const u = new URL(`${OAUTH}/authorize`)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('state', state)
  return u.toString()
}

function basic(clientId: string, clientSecret: string) {
  return 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
}

async function zoomJson<T>(res: Response, what: string): Promise<T> {
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => ({}))) as { reason?: string; message?: string; error?: string }
  const detail = body.reason ?? body.message ?? body.error ?? `HTTP ${res.status}`
  const code = res.status === 401 || body.error === 'invalid_grant' ? 'reconnect' : 'provider_error'
  throw new IntegrationError(`Zoom (${what}): ${detail}`, code)
}

function toTokens(t: { access_token: string; refresh_token?: string; expires_in: number }, now: number): OAuthTokens {
  return { accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiresAt: now + t.expires_in * 1000 }
}

export async function zoomExchangeCode(
  p: { clientId: string; clientSecret: string; code: string; redirectUri: string },
  f: Fetch = fetch,
  now = Date.now(),
): Promise<OAuthTokens> {
  const res = await f(`${OAUTH}/token`, {
    method: 'POST',
    headers: { Authorization: basic(p.clientId, p.clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: p.code, redirect_uri: p.redirectUri }),
  })
  return toTokens(await zoomJson(res, 'obtener el token'), now)
}

export async function zoomRefresh(
  p: { clientId: string; clientSecret: string; refreshToken: string },
  f: Fetch = fetch,
  now = Date.now(),
): Promise<OAuthTokens> {
  const res = await f(`${OAUTH}/token`, {
    method: 'POST',
    headers: { Authorization: basic(p.clientId, p.clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: p.refreshToken }),
  })
  return toTokens(await zoomJson(res, 'renovar el token'), now)
}

export async function zoomRevoke(p: { clientId: string; clientSecret: string; token: string }, f: Fetch = fetch) {
  await f(`${OAUTH}/revoke?token=${encodeURIComponent(p.token)}`, {
    method: 'POST',
    headers: { Authorization: basic(p.clientId, p.clientSecret) },
  })
}

export type ZoomAccount = { userId: string; accountId: string; email: string | null }

export async function zoomGetMe(accessToken: string, f: Fetch = fetch): Promise<ZoomAccount> {
  const res = await f(`${API}/users/me`, { headers: { Authorization: `Bearer ${accessToken}` } })
  const me = await zoomJson<{ id: string; account_id: string; email?: string }>(res, 'leer la cuenta')
  return { userId: me.id, accountId: me.account_id, email: me.email ?? null }
}

/**
 * Sala permanente: reunión recurrente "sin hora fija" (type 3). Mantiene el
 * mismo enlace para siempre y se puede abrir cualquier día.
 */
export async function zoomCreateMeeting(accessToken: string, topic: string, f: Fetch = fetch) {
  const res = await f(`${API}/users/me/meetings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: topic.slice(0, 200),
      type: 3,
      settings: { join_before_host: false, waiting_room: true, auto_recording: 'none' },
    }),
  })
  const m = await zoomJson<{ id: number | string; join_url: string }>(res, 'crear la sala')
  return { externalId: String(m.id), url: m.join_url }
}

// Webhooks --------------------------------------------------------------------

function hmacHex(secret: string, message: string) {
  return createHmac('sha256', secret).update(message).digest('hex')
}

/** Firma `x-zm-signature` = "v0=" + HMAC-SHA256(secreto, "v0:{timestamp}:{cuerpo}"). */
export function zoomSignature(secret: string, timestamp: string, rawBody: string) {
  return `v0=${hmacHex(secret, `v0:${timestamp}:${rawBody}`)}`
}

/** Comprueba la firma y que el evento no tenga más de 5 minutos (evita reenvíos). */
export function verifyZoomSignature(p: {
  secret: string
  signature: string | null
  timestamp: string | null
  rawBody: string
  nowMs?: number
}): boolean {
  if (!p.signature || !p.timestamp || !/^\d+$/.test(p.timestamp)) return false
  const ts = Number(p.timestamp) * (p.timestamp.length > 11 ? 1 : 1000)
  if (Math.abs((p.nowMs ?? Date.now()) - ts) > 5 * 60_000) return false
  const expected = Buffer.from(zoomSignature(p.secret, p.timestamp, p.rawBody))
  const given = Buffer.from(p.signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** Respuesta al reto `endpoint.url_validation` que Zoom envía al guardar la URL del webhook. */
export function zoomUrlValidation(secret: string, plainToken: string) {
  return { plainToken, encryptedToken: hmacHex(secret, plainToken) }
}

export type ZoomParticipantEvent = {
  kind: 'joined' | 'left'
  accountId: string
  meetingId: string
  /** Identificador estable del participante durante la reunión. */
  participantKey: string
  displayName: string | null
  isHost: (host: { userId: string | null; email: string | null }) => boolean
  at: Date
}

type ZoomEventBody = {
  event?: string
  event_ts?: number
  payload?: {
    account_id?: string
    object?: {
      id?: string | number
      host_id?: string
      participant?: {
        id?: string
        user_id?: string
        participant_uuid?: string
        user_name?: string
        email?: string
        join_time?: string
        leave_time?: string
      }
    }
  }
}

/** Traduce `meeting.participant_joined` / `meeting.participant_left`. Otros eventos → null. */
export function parseZoomParticipantEvent(body: unknown): ZoomParticipantEvent | null {
  const b = body as ZoomEventBody
  const kind = b?.event === 'meeting.participant_joined' ? 'joined' : b?.event === 'meeting.participant_left' ? 'left' : null
  const obj = b?.payload?.object
  const p = obj?.participant
  if (!kind || !obj || !p || obj.id === undefined || !b.payload?.account_id) return null
  const key = p.participant_uuid || p.id || p.user_id || p.user_name
  const when = kind === 'joined' ? p.join_time : p.leave_time
  const at = when ? new Date(when) : b.event_ts ? new Date(b.event_ts) : null
  if (!key || !at || Number.isNaN(at.getTime())) return null
  const hostId = obj.host_id ?? null
  const email = p.email?.toLowerCase() ?? null
  return {
    kind,
    accountId: b.payload.account_id,
    meetingId: String(obj.id),
    participantKey: String(key).slice(0, 200),
    displayName: p.user_name ? p.user_name.slice(0, 100) : null,
    isHost: (host) =>
      (!!p.id && (p.id === hostId || p.id === host.userId)) || (!!email && !!host.email && email === host.email.toLowerCase()),
    at,
  }
}
