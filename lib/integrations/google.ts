import { IntegrationError, type OAuthTokens } from './config'

/**
 * Google Meet: OAuth de Google, creación de un "espacio" de Meet permanente por
 * alumno y lectura de quién se conectó (Meet REST API v2). Google no avisa por
 * webhook de forma sencilla, así que el panel pregunta de vez en cuando.
 */
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const MEET = 'https://meet.googleapis.com/v2'
type Fetch = typeof fetch

/**
 * meetings.space.created: crear salas y ver las reuniones de las salas creadas
 * por esta app (nada más del Google de la profesora).
 */
export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/meetings.space.created']

export function googleAuthorizeUrl(clientId: string, redirectUri: string, state: string) {
  const u = new URL(AUTH)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('scope', GOOGLE_SCOPES.join(' '))
  u.searchParams.set('access_type', 'offline')
  u.searchParams.set('prompt', 'consent')
  u.searchParams.set('include_granted_scopes', 'true')
  u.searchParams.set('state', state)
  return u.toString()
}

async function googleJson<T>(res: Response, what: string): Promise<T> {
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => ({}))) as {
    error?: string | { message?: string; status?: string }
    error_description?: string
  }
  const detail =
    typeof body.error === 'object' ? body.error.message : body.error_description ?? body.error ?? `HTTP ${res.status}`
  const code = res.status === 401 || body.error === 'invalid_grant' ? 'reconnect' : 'provider_error'
  throw new IntegrationError(`Google (${what}): ${detail}`, code)
}

function toTokens(t: { access_token: string; refresh_token?: string; expires_in: number }, now: number, keepRefresh: string | null = null): OAuthTokens {
  return { accessToken: t.access_token, refreshToken: t.refresh_token ?? keepRefresh, expiresAt: now + t.expires_in * 1000 }
}

export async function googleExchangeCode(
  p: { clientId: string; clientSecret: string; code: string; redirectUri: string },
  f: Fetch = fetch,
  now = Date.now(),
): Promise<OAuthTokens> {
  const res = await f(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: p.code,
      redirect_uri: p.redirectUri,
      client_id: p.clientId,
      client_secret: p.clientSecret,
    }),
  })
  return toTokens(await googleJson(res, 'obtener el token'), now)
}

export async function googleRefresh(
  p: { clientId: string; clientSecret: string; refreshToken: string },
  f: Fetch = fetch,
  now = Date.now(),
): Promise<OAuthTokens> {
  const res = await f(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: p.refreshToken,
      client_id: p.clientId,
      client_secret: p.clientSecret,
    }),
  })
  // Google no siempre devuelve un refresh_token nuevo: se conserva el anterior.
  return toTokens(await googleJson(res, 'renovar el token'), now, p.refreshToken)
}

export async function googleRevoke(token: string, f: Fetch = fetch) {
  await f(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })
}

export async function googleGetMe(accessToken: string, f: Fetch = fetch) {
  const res = await f('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const me = await googleJson<{ sub: string; email?: string }>(res, 'leer la cuenta')
  return { userId: me.sub, accountId: me.sub, email: me.email ?? null }
}

/** Crea un espacio de Meet (enlace permanente tipo meet.google.com/abc-defg-hij). */
export async function googleCreateSpace(accessToken: string, f: Fetch = fetch) {
  const res = await f(`${MEET}/spaces`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  const s = await googleJson<{ name: string; meetingUri: string }>(res, 'crear la sala')
  return { externalId: s.name, url: s.meetingUri }
}

type ConferenceRecord = { name: string; startTime: string; endTime?: string }
export type MeetParticipant = {
  name: string
  earliestStartTime?: string
  latestEndTime?: string
  signedinUser?: { user?: string; displayName?: string }
  anonymousUser?: { displayName?: string }
  phoneUser?: { displayName?: string }
}

async function listAll<T>(url: string, key: string, accessToken: string, f: Fetch, what: string): Promise<T[]> {
  const out: T[] = []
  let token: string | undefined
  for (let page = 0; page < 20; page++) {
    const u = new URL(url)
    u.searchParams.set('pageSize', '100')
    if (token) u.searchParams.set('pageToken', token)
    const res = await f(u.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
    const body = await googleJson<Record<string, unknown> & { nextPageToken?: string }>(res, what)
    out.push(...((body[key] as T[] | undefined) ?? []))
    token = body.nextPageToken
    if (!token) break
  }
  return out
}

/** Reuniones celebradas en una sala desde una fecha. */
export function googleListConferences(accessToken: string, spaceName: string, since: Date, f: Fetch = fetch) {
  const u = new URL(`${MEET}/conferenceRecords`)
  u.searchParams.set('filter', `space.name = "${spaceName}" AND start_time >= "${since.toISOString()}"`)
  return listAll<ConferenceRecord>(u.toString(), 'conferenceRecords', accessToken, f, 'leer reuniones')
}

export function googleListParticipants(accessToken: string, conferenceName: string, f: Fetch = fetch) {
  return listAll<MeetParticipant>(`${MEET}/${conferenceName}/participants`, 'participants', accessToken, f, 'leer participantes')
}

/** Convierte un participante de Meet en una fila de asistencia (sin emails). */
export function meetParticipantToRow(p: MeetParticipant, hostUserId: string, now = new Date()) {
  if (!p.earliestStartTime) return null
  const joined = new Date(p.earliestStartTime)
  const left = p.latestEndTime ? new Date(p.latestEndTime) : null
  if (Number.isNaN(joined.getTime())) return null
  const name = p.signedinUser?.displayName ?? p.anonymousUser?.displayName ?? p.phoneUser?.displayName ?? null
  return {
    participant_key: p.name.slice(0, 200),
    display_name: name ? name.slice(0, 100) : null,
    is_host: p.signedinUser?.user === `users/${hostUserId}`,
    joined_at: joined.toISOString(),
    left_at: left && left >= joined && left <= now ? left.toISOString() : null,
  }
}
