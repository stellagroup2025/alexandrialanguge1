import { describe, expect, it } from 'vitest'
import {
  buildDesiredEvents,
  calendarAuthorizeUrl,
  calendarRedirectUri,
  CalendarError,
  eventIdFor,
  gcalCreateCalendar,
  gcalDeleteEvent,
  gcalUpsertEvent,
  planCalendarSync,
  type CalLesson,
  type CalStudent,
  type EventBody,
} from '@/lib/integrations/google-calendar'

const ana: CalStudent = { id: 's-ana', first_name: 'Ana', last_name: 'López', meeting_url: 'https://meet.google.com/abc-defg-hij', teacher_id: 'u-profe' }
const luis: CalStudent = { id: 's-luis', first_name: 'Luis', last_name: 'Pérez', meeting_url: null, teacher_id: 'u-gerente' }
const marta: CalStudent = { id: 's-marta', first_name: 'Marta', last_name: null, meeting_url: null, teacher_id: null }
const students = new Map([ana, luis, marta].map((s) => [s.id, s]))

function lesson(p: Partial<CalLesson> & { id: string; student_id: string }): CalLesson {
  return {
    starts_at: '2026-12-09T17:00:00+00:00',
    ends_at: '2026-12-09T18:00:00+00:00',
    status: 'scheduled',
    group_id: null,
    lesson_type: 'Individual',
    meeting_url: null,
    ...p,
  }
}

const L1 = '11111111-2222-4333-8444-555555555555'
const base = {
  students,
  defaultMeetingUrl: 'https://zoom.us/j/1',
  timezone: 'Europe/Madrid',
  siteUrl: 'https://panel.test/',
  targetFor: (t: string | null) => (t === 'u-profe' ? { userId: 'u-profe', reminderMin: 30 } : { userId: 'u-main', reminderMin: null }),
}

describe('OAuth de Google Calendar', () => {
  it('pide sólo el permiso de calendarios propios de la app', () => {
    const u = new URL(calendarAuthorizeUrl('cid', calendarRedirectUri('https://panel.test/'), 'st'))
    expect(u.searchParams.get('scope')).toBe('openid email https://www.googleapis.com/auth/calendar.app.created')
    expect(u.searchParams.get('redirect_uri')).toBe('https://panel.test/admin/integraciones/calendario/callback')
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('state')).toBe('st')
  })
})

describe('eventos que deben estar en Google', () => {
  it('una clase suelta: título, hora, enlace, aviso y id fijo', () => {
    const [ev] = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana' })] })
    expect(ev.key).toBe(`l:${L1}`)
    expect(ev.eventId).toBe('11111111222243338444555555555555')
    expect(ev.eventId).toMatch(/^[a-v0-9]{5,1024}$/)
    expect(ev.target).toEqual({ userId: 'u-profe', reminderMin: 30 })
    expect(ev.body.summary).toBe('Clase · Ana López')
    expect(ev.body.location).toBe('https://meet.google.com/abc-defg-hij')
    expect(ev.body.start).toEqual({ dateTime: '2026-12-09T17:00:00.000Z', timeZone: 'Europe/Madrid' })
    expect(ev.body.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] })
    expect(ev.body.description).toContain('https://panel.test/admin?v=dia&d=2026-12-09')
  })

  it('no lleva notas privadas ni importes', () => {
    const [ev] = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana' })] })
    const text = JSON.stringify(ev.body)
    expect(text).not.toMatch(/€|price|notes/i)
  })

  it('las canceladas no se copian', () => {
    expect(buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana', status: 'cancelled' })] })).toEqual([])
  })

  it('sin profesora conectada va al calendario principal, sin aviso si así está', () => {
    const [ev] = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-marta' })] })
    expect(ev.target).toEqual({ userId: 'u-main', reminderMin: null })
    expect(ev.body.summary).toBe('Clase · Marta')
    expect(ev.body.location).toBe('https://zoom.us/j/1')
    expect(ev.body.reminders.overrides).toEqual([])
  })

  it('el tipo de clase se añade si dice algo', () => {
    const [ev] = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana', lesson_type: 'Conversación' })] })
    expect(ev.body.summary).toBe('Clase · Ana López (Conversación)')
  })

  it('un grupo a la misma hora es un solo evento', () => {
    const g = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    const evs = buildDesiredEvents({
      ...base,
      lessons: [
        lesson({ id: 'b0000000-0000-4000-8000-000000000002', student_id: 's-luis', group_id: g, lesson_type: 'Grupo' }),
        lesson({ id: 'a0000000-0000-4000-8000-000000000001', student_id: 's-ana', group_id: g, lesson_type: 'Grupo' }),
        lesson({ id: 'c0000000-0000-4000-8000-000000000003', student_id: 's-marta', group_id: g, lesson_type: 'Grupo' }),
      ],
    })
    expect(evs).toHaveLength(1)
    expect(evs[0].body.summary).toBe('Clase de grupo · Ana, Luis y Marta')
    expect(evs[0].lessonIds).toHaveLength(3)
    expect(evs[0].eventId).toMatch(/^[a-v0-9]{32}$/)
    expect(evs[0].eventId).toBe(eventIdFor(evs[0].key))
  })

  it('la huella cambia si cambia algo visible', () => {
    const a = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana' })] })[0]
    const b = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana', starts_at: '2026-12-09T18:00:00Z', ends_at: '2026-12-09T19:00:00Z' })] })[0]
    const c = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana' })] })[0]
    expect(a.hash).not.toBe(b.hash)
    expect(a.hash).toBe(c.hash)
  })
})

describe('qué cambiar en Google', () => {
  const [ev] = buildDesiredEvents({ ...base, lessons: [lesson({ id: L1, student_id: 's-ana' })] })
  const link = { event_key: ev.key, user_id: 'u-profe', google_event_id: ev.eventId, body_hash: ev.hash }
  const all = new Set(['u-profe', 'u-main'])

  it('nada si ya está copiada igual', () => {
    expect(planCalendarSync([ev], [link], all)).toEqual({ ops: [], unchanged: 1, blocked: 0 })
  })
  it('nueva o cambiada: se crea o actualiza', () => {
    expect(planCalendarSync([ev], [], all).ops).toEqual([{ op: 'upsert', event: ev, userId: 'u-profe', moveFrom: null }])
    expect(planCalendarSync([ev], [{ ...link, body_hash: 'otra' }], all).ops[0]).toMatchObject({ op: 'upsert', moveFrom: null })
  })
  it('borrada o cancelada en el panel: se borra en Google', () => {
    expect(planCalendarSync([], [link], all).ops).toEqual([{ op: 'delete', key: ev.key, userId: 'u-profe', eventId: ev.eventId }])
  })
  it('cambia de profesora: se mueve de calendario', () => {
    expect(planCalendarSync([ev], [{ ...link, user_id: 'u-main' }], all).ops[0]).toMatchObject({
      op: 'upsert',
      userId: 'u-profe',
      moveFrom: { userId: 'u-main', eventId: ev.eventId },
    })
  })
  it('si la cuenta necesita reconectar, no se toca nada suyo', () => {
    const r = planCalendarSync([ev], [link], new Set(['u-main']))
    expect(r.ops).toEqual([])
    expect(r.blocked).toBe(1)
    expect(planCalendarSync([], [link], new Set(['u-main'])).ops).toEqual([])
  })
  it('sin ningún calendario de destino, lo copiado se quita', () => {
    const lost = { ...ev, target: null }
    expect(planCalendarSync([lost], [link], all).ops).toEqual([{ op: 'delete', key: ev.key, userId: 'u-profe', eventId: ev.eventId }])
  })
})

/** fetch simulado: responde por orden y apunta las llamadas. */
function fakeFetch(responses: { status: number; body?: unknown }[]) {
  const calls: { url: string; method: string; body?: string }[] = []
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined })
    const r = responses.shift() ?? { status: 500 }
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status })
  }) as unknown as typeof fetch
  return { f, calls }
}

const body = { summary: 'x' } as unknown as EventBody

describe('API de Google Calendar (simulada)', () => {
  it('actualiza si existe', async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: {} }])
    await gcalUpsertEvent('tok', 'cal@group', 'abc123', body, f)
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('PUT')
    expect(calls[0].url).toContain('/calendars/cal%40group/events/abc123?sendUpdates=none')
  })
  it('si no existe, lo crea con el id fijo', async () => {
    const { f, calls } = fakeFetch([{ status: 404 }, { status: 200, body: {} }])
    await gcalUpsertEvent('tok', 'cal', 'abc123', body, f)
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'POST'])
    expect(JSON.parse(calls[1].body!)).toMatchObject({ id: 'abc123', summary: 'x' })
  })
  it('si otra copia lo creó a la vez, lo actualiza', async () => {
    const { f, calls } = fakeFetch([{ status: 404 }, { status: 409 }, { status: 200, body: {} }])
    await gcalUpsertEvent('tok', 'cal', 'abc123', body, f)
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'POST', 'PUT'])
  })
  it('si el calendario ya no existe, avisa para crear otro', async () => {
    const { f } = fakeFetch([{ status: 404 }, { status: 404 }])
    await expect(gcalUpsertEvent('tok', 'cal', 'abc123', body, f)).rejects.toMatchObject({ kind: 'gone' })
  })
  it('permiso retirado → reconectar; demasiadas peticiones → esperar', async () => {
    const a = fakeFetch([{ status: 401, body: { error: { message: 'Invalid Credentials' } } }])
    await expect(gcalUpsertEvent('tok', 'cal', 'abc123', body, a.f)).rejects.toMatchObject({ code: 'reconnect' })
    const b = fakeFetch([{ status: 403, body: { error: { message: 'Rate', errors: [{ reason: 'rateLimitExceeded' }] } } }])
    await expect(gcalUpsertEvent('tok', 'cal', 'abc123', body, b.f)).rejects.toMatchObject({ kind: 'rate_limit' })
  })
  it('sin la casilla de Calendar marcada pide reconectar', async () => {
    const { f } = fakeFetch([{ status: 403, body: { error: { message: 'Insufficient', errors: [{ reason: 'insufficientPermissions' }] } } }])
    const err = await gcalCreateCalendar('tok', 'Europe/Madrid', f).catch((e) => e)
    expect(err).toBeInstanceOf(CalendarError)
    expect(err).toMatchObject({ kind: 'scope', code: 'reconnect' })
  })
  it('borrar algo que ya no está no es un error', async () => {
    const { f } = fakeFetch([{ status: 410 }])
    await expect(gcalDeleteEvent('tok', 'cal', 'abc123', f)).resolves.toBeUndefined()
  })
  it('crea el calendario «Clases» en la zona de la academia', async () => {
    const { f, calls } = fakeFetch([{ status: 200, body: { id: 'nuevo@group.calendar.google.com' } }])
    expect(await gcalCreateCalendar('tok', 'Europe/Madrid', f)).toBe('nuevo@group.calendar.google.com')
    expect(JSON.parse(calls[0].body!)).toMatchObject({ summary: 'Clases', timeZone: 'Europe/Madrid' })
  })
})
