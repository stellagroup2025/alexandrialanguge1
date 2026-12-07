import { createHash } from 'node:crypto'
import { IntegrationError } from './config'
import type { Vars } from '@/lib/i18n/core'

/**
 * Google Calendar: el panel copia sus clases a un calendario «Clases» que crea
 * en el Google de la profesora. Sólo en ese sentido (lo que se cambie en Google
 * no vuelve al panel). Módulo puro: sin base de datos, probado con Vitest.
 */
const API = 'https://www.googleapis.com/calendar/v3'
type Fetch = typeof fetch

/**
 * calendar.app.created: crear calendarios propios y gestionar SÓLO sus eventos.
 * El panel no puede ver ni tocar el resto de la agenda de la profesora.
 */
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
export const CALENDAR_SCOPES = ['openid', 'email', CALENDAR_SCOPE]
export const CALENDAR_NAME = 'Clases'

export function calendarRedirectUri(siteUrl: string) {
  return `${siteUrl.replace(/\/$/, '')}/admin/integraciones/calendario/callback`
}

export function calendarAuthorizeUrl(clientId: string, redirectUri: string, state: string) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('scope', CALENDAR_SCOPES.join(' '))
  u.searchParams.set('access_type', 'offline')
  u.searchParams.set('prompt', 'consent')
  u.searchParams.set('state', state)
  return u.toString()
}

// Errores -------------------------------------------------------------------------

/**
 * gone: el calendario «Clases» ya no existe (lo borró en Google).
 * rate_limit: Google pide esperar; se sigue en la próxima copia.
 */
export class CalendarError extends IntegrationError {
  constructor(
    message: string,
    code: IntegrationError['code'],
    readonly kind: 'gone' | 'rate_limit' | 'scope' | 'other',
    vars?: Vars,
  ) {
    super(message, code, vars)
  }
}

async function fail(res: Response, what: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string | { message?: string; status?: string; errors?: { reason?: string }[] }
    error_description?: string
  }
  const err = typeof body.error === 'object' ? body.error : null
  const reason = err?.errors?.[0]?.reason ?? err?.status ?? (typeof body.error === 'string' ? body.error : '')
  const detail = (err?.message ?? body.error_description ?? (typeof body.error === 'string' ? body.error : '') ?? '') || `HTTP ${res.status}`
  if (res.status === 401 || reason === 'invalid_grant')
    throw new CalendarError('La cuenta de Google ya no da permiso. Vuelve a conectarla en Ajustes.', 'reconnect', 'other')
  if (res.status === 429 || /rateLimitExceeded|userRateLimitExceeded|RESOURCE_EXHAUSTED/.test(reason))
    throw new CalendarError('Google pide esperar un poco. Se seguirá copiando en unos minutos.', 'provider_error', 'rate_limit')
  if (res.status === 403 && /insufficientPermissions|PERMISSION_DENIED|ACCESS_TOKEN_SCOPE_INSUFFICIENT|forbidden/i.test(reason))
    throw new CalendarError(
      'Google no dio permiso para el calendario. Al conectar, marca la casilla de Google Calendar.',
      'reconnect',
      'scope',
    )
  throw new CalendarError('Google Calendar ({what}): {detail}', 'provider_error', 'other', { what, detail: detail.slice(0, 200) })
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' })

// Calendario ----------------------------------------------------------------------

export async function gcalCreateCalendar(token: string, timeZone: string, f: Fetch = fetch) {
  const res = await f(`${API}/calendars`, {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({
      summary: CALENDAR_NAME,
      description: 'Clases copiadas desde el panel. Los cambios hechos aquí no se guardan en el panel.',
      timeZone,
    }),
  })
  if (!res.ok) return fail(res, 'crear el calendario')
  const cal = (await res.json()) as { id: string }
  return cal.id
}

export async function gcalCalendarExists(token: string, calendarId: string, f: Fetch = fetch) {
  const res = await f(`${API}/calendars/${encodeURIComponent(calendarId)}`, { headers: auth(token) })
  if (res.ok) return true
  if (res.status === 404 || res.status === 410) return false
  return fail(res, 'leer el calendario')
}

export async function gcalDeleteCalendar(token: string, calendarId: string, f: Fetch = fetch) {
  const res = await f(`${API}/calendars/${encodeURIComponent(calendarId)}`, { method: 'DELETE', headers: auth(token) })
  if (res.ok || res.status === 404 || res.status === 410) return
  return fail(res, 'borrar el calendario')
}

// Eventos -------------------------------------------------------------------------

export type EventBody = {
  summary: string
  description: string
  location?: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  status: 'confirmed'
  transparency: 'opaque'
  reminders: { useDefault: false; overrides: { method: 'popup'; minutes: number }[] }
  extendedProperties: { private: Record<string, string> }
}

function eventUrl(calendarId: string, eventId?: string) {
  const base = `${API}/calendars/${encodeURIComponent(calendarId)}/events`
  return eventId ? `${base}/${eventId}` : base
}

/**
 * Crea o actualiza el evento con un id fijo (el de la clase): repetirlo no
 * duplica nada. Un evento borrado antes en Google se recupera con PUT.
 */
export async function gcalUpsertEvent(token: string, calendarId: string, eventId: string, body: EventBody, f: Fetch = fetch) {
  const put = () =>
    f(`${eventUrl(calendarId, eventId)}?sendUpdates=none`, { method: 'PUT', headers: auth(token), body: JSON.stringify(body) })
  let res = await put()
  if (res.ok) return
  if (res.status !== 404) return fail(res, 'actualizar la clase')
  res = await f(`${eventUrl(calendarId)}?sendUpdates=none`, {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({ ...body, id: eventId }),
  })
  if (res.ok) return
  // Otra copia lo creó a la vez: se actualiza.
  if (res.status === 409) {
    res = await put()
    if (res.ok) return
    return fail(res, 'actualizar la clase')
  }
  // Si al crear tampoco existe el calendario, es que lo han borrado en Google.
  if (res.status === 404) throw new CalendarError('El calendario «Clases» ya no existe en Google.', 'provider_error', 'gone')
  return fail(res, 'crear la clase')
}

export async function gcalDeleteEvent(token: string, calendarId: string, eventId: string, f: Fetch = fetch) {
  const res = await f(`${eventUrl(calendarId, eventId)}?sendUpdates=none`, { method: 'DELETE', headers: auth(token) })
  if (res.ok || res.status === 404 || res.status === 410) return
  return fail(res, 'borrar la clase')
}

// Qué debe haber en Google ----------------------------------------------------------

export type CalLesson = {
  id: string
  student_id: string
  starts_at: string
  ends_at: string
  status: string
  group_id: string | null
  lesson_type: string
  meeting_url: string | null
}
export type CalStudent = {
  id: string
  first_name: string
  last_name: string | null
  meeting_url: string | null
  teacher_id: string | null
}
/** Calendario de destino: de quién es y con qué aviso. */
export type CalTarget = { userId: string; reminderMin: number | null }

export type DesiredEvent = {
  key: string
  eventId: string
  /** null: no hay calendario conectado para esta clase. */
  target: CalTarget | null
  lessonIds: string[]
  startsAt: string
  body: EventBody
  hash: string
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

/**
 * Id de evento de Google: sólo [a-v0-9]. El uuid de la clase en hexadecimal ya
 * lo cumple; los grupos usan una huella de grupo + hora.
 */
export function eventIdFor(key: string) {
  return key.startsWith('l:') ? key.slice(2).replace(/-/g, '').toLowerCase() : sha(key).slice(0, 32)
}

function fullName(s: CalStudent) {
  return [s.first_name, s.last_name].filter(Boolean).join(' ').trim()
}

function listNames(names: string[]) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** Tipos que no aportan nada en el título. */
const PLAIN_TYPES = new Set(['individual', 'grupo', 'group', 'clase'])

export function buildEventBody(p: {
  key: string
  lessons: CalLesson[]
  students: Map<string, CalStudent>
  defaultMeetingUrl: string | null
  timezone: string
  siteUrl: string
  reminderMin: number | null
}): EventBody {
  const first = p.lessons[0]
  const people = p.lessons
    .map((l) => p.students.get(l.student_id))
    .filter((s): s is CalStudent => !!s)
    .sort((a, b) => fullName(a).localeCompare(fullName(b), 'es'))
  const group = p.lessons.length > 1
  const type = first.lesson_type.trim()
  const typeSuffix = type && !PLAIN_TYPES.has(type.toLowerCase()) ? ` (${type})` : ''
  const summary = group
    ? `Clase de grupo · ${listNames(people.map((s) => s.first_name))}${typeSuffix}`
    : `Clase · ${people[0] ? fullName(people[0]) : 'Alumno'}${typeSuffix}`

  const meeting = first.meeting_url ?? people[0]?.meeting_url ?? p.defaultMeetingUrl ?? null
  const day = first.starts_at ? localDay(first.starts_at, p.timezone) : null
  const panel = `${p.siteUrl.replace(/\/$/, '')}/admin${day ? `?v=dia&d=${day}` : ''}`
  const description = [
    meeting ? `Videollamada: ${meeting}` : null,
    `Abrir en el panel: ${panel}`,
    '',
    'Copiada desde el panel de clases. Los cambios hechos aquí en Google no se guardan en el panel.',
  ]
    .filter((x) => x !== null)
    .join('\n')

  return {
    summary,
    description,
    ...(meeting ? { location: meeting } : {}),
    start: { dateTime: new Date(first.starts_at).toISOString(), timeZone: p.timezone },
    end: { dateTime: new Date(first.ends_at).toISOString(), timeZone: p.timezone },
    status: 'confirmed',
    transparency: 'opaque',
    reminders: { useDefault: false, overrides: p.reminderMin === null ? [] : [{ method: 'popup', minutes: p.reminderMin }] },
    extendedProperties: { private: { origen: 'panel-clases', clave: p.key } },
  }
}

function localDay(instant: string, tz: string) {
  // en-CA da AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(instant),
  )
}

/**
 * Agrupa las clases en eventos (las de un grupo a la misma hora, un solo
 * evento) y decide a qué calendario va cada uno. Las canceladas no se copian.
 */
export function buildDesiredEvents(p: {
  lessons: CalLesson[]
  students: Map<string, CalStudent>
  defaultMeetingUrl: string | null
  timezone: string
  siteUrl: string
  targetFor: (teacherId: string | null) => CalTarget | null
}): DesiredEvent[] {
  const byKey = new Map<string, CalLesson[]>()
  for (const l of p.lessons) {
    if (l.status === 'cancelled') continue
    const key = l.group_id ? `g:${l.group_id}:${new Date(l.starts_at).toISOString()}` : `l:${l.id}`
    const arr = byKey.get(key) ?? []
    arr.push(l)
    byKey.set(key, arr)
  }
  const out: DesiredEvent[] = []
  for (const [key, lessons] of byKey) {
    lessons.sort((a, b) => a.id.localeCompare(b.id))
    const teachers = lessons.map((l) => p.students.get(l.student_id)?.teacher_id ?? null)
    const target = p.targetFor(teachers.find((t) => t !== null) ?? null)
    const body = buildEventBody({ ...p, key, lessons, reminderMin: target?.reminderMin ?? null })
    out.push({
      key,
      eventId: eventIdFor(key),
      target,
      lessonIds: lessons.map((l) => l.id),
      startsAt: body.start.dateTime,
      body,
      hash: sha(JSON.stringify(body)).slice(0, 40),
    })
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
}

// Qué hay que cambiar ----------------------------------------------------------------

export type EventLink = { event_key: string; user_id: string; google_event_id: string; body_hash: string }

export type CalendarOp =
  | { op: 'delete'; key: string; userId: string; eventId: string }
  | { op: 'upsert'; event: DesiredEvent; userId: string; moveFrom: { userId: string; eventId: string } | null }

/**
 * Compara lo que debe haber con lo que se copió la última vez. `usable`: dueñas
 * de calendario a las que ahora se puede escribir (las que necesitan
 * reconectar se dejan como están hasta que vuelvan).
 */
export function planCalendarSync(desired: DesiredEvent[], links: EventLink[], usable: Set<string>) {
  const linkByKey = new Map(links.map((l) => [l.event_key, l]))
  const wanted = new Set<string>()
  const deletes: CalendarOp[] = []
  const upserts: CalendarOp[] = []
  let unchanged = 0
  let blocked = 0

  for (const ev of desired) {
    const link = linkByKey.get(ev.key)
    if (!ev.target) continue // sin calendario: si estaba copiada, se borra abajo
    wanted.add(ev.key)
    const to = ev.target.userId
    if (!usable.has(to)) {
      blocked++
      continue
    }
    if (link && link.user_id === to && link.body_hash === ev.hash) {
      unchanged++
      continue
    }
    const moveFrom =
      link && link.user_id !== to && usable.has(link.user_id) ? { userId: link.user_id, eventId: link.google_event_id } : null
    upserts.push({ op: 'upsert', event: ev, userId: to, moveFrom })
  }
  for (const link of links) {
    if (wanted.has(link.event_key)) continue
    if (!usable.has(link.user_id)) {
      blocked++
      continue
    }
    deletes.push({ op: 'delete', key: link.event_key, userId: link.user_id, eventId: link.google_event_id })
  }
  return { ops: [...deletes, ...upserts], unchanged, blocked }
}
