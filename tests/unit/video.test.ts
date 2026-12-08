import { createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { encryptJson, decryptJson } from '@/lib/integrations/crypto'
import { IntegrationError, isValidTokenKey, missingEnv, providerCredentials, providerFromSlug, redirectUri } from '@/lib/integrations/config'
import {
  parseZoomParticipantEvent,
  verifyZoomSignature,
  zoomAuthorizeUrl,
  zoomExchangeCode,
  zoomSignature,
  zoomUrlValidation,
} from '@/lib/integrations/zoom'
import { googleAuthorizeUrl, googleRefresh, meetParticipantToRow } from '@/lib/integrations/google'
import { attendanceLabel, lessonAttendance } from '@/lib/integrations/attendance'

const key = randomBytes(32).toString('base64')

describe('cifrado de tokens', () => {
  it('cifra y descifra', () => {
    const tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: 123 }
    const c = encryptJson(tokens, key)
    expect(c.startsWith('v1.')).toBe(true)
    expect(c).not.toContain('accessToken')
    expect(decryptJson(c, key)).toEqual(tokens)
  })
  it('cada cifrado es distinto (IV aleatorio)', () => {
    expect(encryptJson({ a: 1 }, key)).not.toBe(encryptJson({ a: 1 }, key))
  })
  it('detecta manipulación y clave equivocada', () => {
    const c = encryptJson({ a: 1 }, key)
    const raw = Buffer.from(c.slice(3), 'base64')
    raw[raw.length - 1] ^= 1
    expect(() => decryptJson(`v1.${raw.toString('base64')}`, key)).toThrow()
    expect(() => decryptJson(c, randomBytes(32).toString('base64'))).toThrow()
  })
  it('exige una clave de 32 bytes', () => {
    expect(() => encryptJson({}, Buffer.from('corta').toString('base64'))).toThrow(/32 bytes/)
  })
})

describe('configuración', () => {
  const full = {
    VIDEO_TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'),
    SUPABASE_SERVICE_ROLE_KEY: 's',
    NEXT_PUBLIC_SITE_URL: 'https://x.test',
    ZOOM_CLIENT_ID: 'id',
    ZOOM_CLIENT_SECRET: 'sec',
    ZOOM_WEBHOOK_SECRET_TOKEN: 'wh',
  }
  it('sin variables queda "sin configurar"', () => {
    expect(missingEnv('zoom', {})).toContain('ZOOM_CLIENT_ID')
    expect(providerCredentials('zoom', {})).toBeNull()
    expect(missingEnv('zoom', full)).toEqual([])
    expect(missingEnv('google_meet', full)).toEqual(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'])
  })
  it('una VIDEO_TOKEN_KEY que no es de 32 bytes en base64 cuenta como que falta', () => {
    expect(missingEnv('zoom', { ...full, VIDEO_TOKEN_KEY: 'k' })).toEqual(['VIDEO_TOKEN_KEY'])
    expect(missingEnv('zoom', { ...full, VIDEO_TOKEN_KEY: Buffer.alloc(16).toString('base64') })).toEqual(['VIDEO_TOKEN_KEY'])
    expect(missingEnv('zoom', { ...full, VIDEO_TOKEN_KEY: ` ${full.VIDEO_TOKEN_KEY}\n` })).toEqual([])
    expect(providerCredentials('zoom', { ...full, VIDEO_TOKEN_KEY: 'k' })).toBeNull()
    expect(isValidTokenKey(Buffer.alloc(32).toString('base64').replace('=', ''))).toBe(true)
  })
  it('rutas por proveedor', () => {
    expect(providerFromSlug('zoom')).toBe('zoom')
    expect(providerFromSlug('google')).toBe('google_meet')
    expect(providerFromSlug('teams')).toBeNull()
    expect(redirectUri('google_meet', 'https://x.test/')).toBe('https://x.test/admin/integraciones/google/callback')
  })
})

describe('Zoom: OAuth', () => {
  it('URL de autorización', () => {
    const u = new URL(zoomAuthorizeUrl('cid', 'https://x.test/cb', 'st'))
    expect(u.origin + u.pathname).toBe('https://zoom.us/oauth/authorize')
    expect(u.searchParams.get('client_id')).toBe('cid')
    expect(u.searchParams.get('redirect_uri')).toBe('https://x.test/cb')
    expect(u.searchParams.get('state')).toBe('st')
  })
  it('cambia el código por tokens con autenticación básica', async () => {
    let seen: { url: string; init: RequestInit } | null = null
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ access_token: 'at', refresh_token: 'rt', expires_in: 3600 }), { status: 200 })
    }) as unknown as typeof fetch
    const t = await zoomExchangeCode({ clientId: 'id', clientSecret: 'sec', code: 'c', redirectUri: 'https://x.test/cb' }, fakeFetch, 1000)
    expect(t).toEqual({ accessToken: 'at', refreshToken: 'rt', expiresAt: 1000 + 3600_000 })
    expect(seen!.url).toBe('https://zoom.us/oauth/token')
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe('Basic ' + Buffer.from('id:sec').toString('base64'))
    expect(String(seen!.init.body)).toContain('grant_type=authorization_code')
  })
  it('un permiso retirado pide reconectar', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ error: 'invalid_grant', reason: 'Invalid Token!' }), { status: 401 })) as unknown as typeof fetch
    const err = await zoomExchangeCode({ clientId: 'i', clientSecret: 's', code: 'c', redirectUri: 'r' }, fakeFetch).catch((e) => e)
    expect(err).toBeInstanceOf(IntegrationError)
    expect(err.code).toBe('reconnect')
  })
})

describe('Zoom: webhook', () => {
  const secret = 'secreto'
  const body = '{"event":"x"}'
  const now = 1_800_000_000_000
  const ts = String(now / 1000)

  it('firma HMAC según la documentación de Zoom', () => {
    const expected = 'v0=' + createHmac('sha256', secret).update(`v0:${ts}:${body}`).digest('hex')
    expect(zoomSignature(secret, ts, body)).toBe(expected)
  })
  it('acepta la firma correcta y rechaza las demás', () => {
    const signature = zoomSignature(secret, ts, body)
    expect(verifyZoomSignature({ secret, signature, timestamp: ts, rawBody: body, nowMs: now })).toBe(true)
    expect(verifyZoomSignature({ secret: 'otro', signature, timestamp: ts, rawBody: body, nowMs: now })).toBe(false)
    expect(verifyZoomSignature({ secret, signature, timestamp: ts, rawBody: body + ' ', nowMs: now })).toBe(false)
    expect(verifyZoomSignature({ secret, signature: null, timestamp: ts, rawBody: body, nowMs: now })).toBe(false)
    expect(verifyZoomSignature({ secret, signature: 'v0=corta', timestamp: ts, rawBody: body, nowMs: now })).toBe(false)
  })
  it('rechaza eventos de hace más de 5 minutos (reenvíos)', () => {
    const signature = zoomSignature(secret, ts, body)
    expect(verifyZoomSignature({ secret, signature, timestamp: ts, rawBody: body, nowMs: now + 6 * 60_000 })).toBe(false)
  })
  it('responde al reto de validación de la URL', () => {
    expect(zoomUrlValidation(secret, 'abc')).toEqual({
      plainToken: 'abc',
      encryptedToken: createHmac('sha256', secret).update('abc').digest('hex'),
    })
  })

  const joined = {
    event: 'meeting.participant_joined',
    event_ts: 1,
    payload: {
      account_id: 'acc',
      object: {
        id: 85012345678,
        host_id: 'host-1',
        participant: { participant_uuid: 'pu-1', id: 'zoom-user-9', user_name: 'Ana', email: 'ANA@x.test', join_time: '2026-12-02T17:01:00Z' },
      },
    },
  }

  it('lee la entrada de un participante (sin guardar emails)', () => {
    const e = parseZoomParticipantEvent(joined)!
    expect(e.kind).toBe('joined')
    expect(e.meetingId).toBe('85012345678')
    expect(e.participantKey).toBe('pu-1')
    expect(e.at.toISOString()).toBe('2026-12-02T17:01:00.000Z')
    expect(Object.values(e)).not.toContain('ANA@x.test')
    expect(e.isHost({ userId: null, email: null })).toBe(false)
  })
  it('reconoce a la profesora como anfitriona', () => {
    const host = structuredClone(joined)
    host.payload.object.participant.id = 'host-1'
    expect(parseZoomParticipantEvent(host)!.isHost({ userId: null, email: null })).toBe(true)
    expect(parseZoomParticipantEvent(joined)!.isHost({ userId: null, email: 'ana@x.test' })).toBe(true)
  })
  it('lee la salida e ignora otros eventos o datos incompletos', () => {
    const left = structuredClone(joined) as typeof joined & { payload: { object: { participant: { leave_time?: string } } } }
    left.event = 'meeting.participant_left'
    left.payload.object.participant.leave_time = '2026-12-02T17:55:00Z'
    expect(parseZoomParticipantEvent(left)!.at.toISOString()).toBe('2026-12-02T17:55:00.000Z')
    expect(parseZoomParticipantEvent({ ...joined, event: 'meeting.started' })).toBeNull()
    expect(parseZoomParticipantEvent({ event: 'meeting.participant_joined', payload: {} })).toBeNull()
    expect(parseZoomParticipantEvent(null)).toBeNull()
  })
})

describe('Google Meet', () => {
  it('pide permiso mínimo y acceso permanente', () => {
    const u = new URL(googleAuthorizeUrl('cid', 'https://x.test/cb', 'st'))
    expect(u.searchParams.get('scope')).toBe('openid email https://www.googleapis.com/auth/meetings.space.created')
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('prompt')).toBe('consent')
  })
  it('al renovar conserva el refresh token si Google no manda otro', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ access_token: 'nuevo', expires_in: 3599 }), { status: 200 })) as unknown as typeof fetch
    const t = await googleRefresh({ clientId: 'i', clientSecret: 's', refreshToken: 'rt-viejo' }, fakeFetch, 0)
    expect(t).toEqual({ accessToken: 'nuevo', refreshToken: 'rt-viejo', expiresAt: 3599_000 })
  })
  it('convierte participantes en filas de asistencia', () => {
    const now = new Date('2026-12-02T19:00:00Z')
    const student = meetParticipantToRow(
      {
        name: 'conferenceRecords/c1/participants/p1',
        earliestStartTime: '2026-12-02T17:00:00Z',
        latestEndTime: '2026-12-02T17:58:00Z',
        signedinUser: { user: 'users/999', displayName: 'Ana' },
      },
      '123',
      now,
    )!
    expect(student).toMatchObject({ is_host: false, display_name: 'Ana', left_at: '2026-12-02T17:58:00.000Z' })
    const host = meetParticipantToRow({ name: 'x/p2', earliestStartTime: '2026-12-02T17:00:00Z', signedinUser: { user: 'users/123' } }, '123', now)!
    expect(host.is_host).toBe(true)
    expect(host.left_at).toBeNull()
    expect(meetParticipantToRow({ name: 'x/p3' }, '123', now)).toBeNull()
  })
})

describe('asistencia por clase', () => {
  const lesson = { starts_at: '2026-12-02T17:00:00Z', ends_at: '2026-12-02T18:00:00Z' }
  const after = { now: new Date('2026-12-02T20:00:00Z'), trackedSince: new Date('2026-11-01T00:00:00Z'), dataUntil: new Date('2026-12-02T20:00:00Z') }
  const p = (joined: string, left: string | null, is_host = false) => ({ joined_at: joined, left_at: left, is_host })

  it('nada antes de la clase', () => {
    expect(lessonAttendance(lesson, [], { ...after, now: new Date('2026-12-02T16:00:00Z') })).toBeNull()
  })
  it('suma minutos sin contar solapes ni a la profesora', () => {
    const a = lessonAttendance(
      lesson,
      [
        p('2026-12-02T17:02:00Z', '2026-12-02T17:30:00Z'),
        p('2026-12-02T17:20:00Z', '2026-12-02T17:40:00Z'), // se solapa: reconexión
        p('2026-12-02T17:45:00Z', '2026-12-02T17:55:00Z'),
        p('2026-12-02T16:00:00Z', '2026-12-02T19:00:00Z', true), // anfitriona
      ],
      after,
    )
    expect(a).toEqual({ state: 'connected', minutes: 48, firstJoin: '2026-12-02T17:02:00.000Z' })
    expect(attendanceLabel(a!)).toBe('Se conectó · 48 min')
  })
  it('recorta a la ventana de ±30 min e ignora conexiones de otro día', () => {
    const a = lessonAttendance(
      lesson,
      [p('2026-12-02T15:00:00Z', '2026-12-02T18:10:00Z'), p('2026-12-01T17:00:00Z', '2026-12-01T18:00:00Z')],
      after,
    )
    expect(a).toMatchObject({ state: 'connected', minutes: 100 })
  })
  it('en la llamada si sigue conectado', () => {
    const a = lessonAttendance(lesson, [p('2026-12-02T17:00:00Z', null)], { ...after, now: new Date('2026-12-02T17:20:00Z') })
    expect(a).toEqual({ state: 'in_call', minutes: 20, firstJoin: '2026-12-02T17:00:00.000Z' })
  })
  it('"no se conectó" sólo con datos de toda la clase', () => {
    expect(lessonAttendance(lesson, [], after)).toEqual({ state: 'absent' })
    // La clase aún no ha terminado
    expect(lessonAttendance(lesson, [], { ...after, now: new Date('2026-12-02T17:30:00Z') })).toBeNull()
    // La cuenta se conectó después de empezar la clase
    expect(lessonAttendance(lesson, [], { ...after, trackedSince: new Date('2026-12-02T17:10:00Z') })).toBeNull()
    // Meet aún no ha sincronizado hasta el final de la clase
    expect(lessonAttendance(lesson, [], { ...after, dataUntil: new Date('2026-12-02T17:50:00Z') })).toBeNull()
    // Sólo estuvo la profesora
    expect(lessonAttendance(lesson, [p('2026-12-02T17:00:00Z', '2026-12-02T18:00:00Z', true)], after)).toEqual({ state: 'absent' })
  })
})
