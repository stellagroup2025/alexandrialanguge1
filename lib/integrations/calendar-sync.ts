import 'server-only'
import { after } from 'next/server'
import type { AdminContext } from '@/lib/admin/context'
import { addDays, todayIso, zonedToUtc } from '@/lib/admin/dates'
import { redactForLog } from '@/lib/admin/errors'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSiteUrl } from '@/lib/supabase/env'
import { IntegrationError, isValidTokenKey, missingEnv, providerCredentials, type OAuthTokens } from './config'
import { decryptJson, encryptJson } from './crypto'
import { googleRefresh, googleRevoke } from './google'
import {
  buildDesiredEvents,
  CalendarError,
  gcalCalendarExists,
  gcalCreateCalendar,
  gcalDeleteCalendar,
  gcalDeleteEvent,
  gcalUpsertEvent,
  planCalendarSync,
  type CalLesson,
  type CalStudent,
  type CalTarget,
} from './google-calendar'

/**
 * Copia de las clases a Google Calendar (servidor). Cada miembro puede conectar
 * su Google; las clases de un alumno van al de su profesora y, si no lo tiene,
 * al de la cuenta maestra o la gerencia. Siempre con un workspace_id ya
 * verificado (service_role: ver lib/supabase/admin.ts).
 */

/** Mismas variables que Google Meet (mismo proyecto de Google). */
export function calendarMissingEnv() {
  return missingEnv('google_meet')
}

function tokenKey() {
  const key = process.env.VIDEO_TOKEN_KEY
  if (!isValidTokenKey(key))
    throw new IntegrationError('VIDEO_TOKEN_KEY falta o no es válida en el servidor (debe ser de 32 bytes en base64).', 'not_configured')
  return key.trim()
}

// Conexión y tokens -------------------------------------------------------------------

export async function saveCalendarConnection(
  workspaceId: string,
  userId: string,
  account: { accountId: string; email: string | null },
  tokens: OAuthTokens,
) {
  // Se cifra antes de escribir nada: si falla, no queda una conexión sin tokens.
  const ciphertext = encryptJson(tokens, tokenKey())
  const db = createAdminClient()
  const { error } = await db.from('calendar_connections').upsert(
    {
      workspace_id: workspaceId,
      user_id: userId,
      account_id: account.accountId,
      account_email: account.email,
      connected_at: new Date().toISOString(),
      last_error: null,
      sync_error: null,
    },
    { onConflict: 'workspace_id,user_id' },
  )
  if (error) throw new Error(error.message)
  const { error: e2 } = await db.from('calendar_credentials').upsert(
    { workspace_id: workspaceId, user_id: userId, token_ciphertext: ciphertext, updated_at: new Date().toISOString() },
    { onConflict: 'workspace_id,user_id' },
  )
  if (e2) throw new Error(e2.message)
}

const clean = (message: string | null) => (message ? redactForLog(message).slice(0, 500) : null)

async function setError(workspaceId: string, userId: string, field: 'last_error' | 'sync_error', message: string | null) {
  await createAdminClient()
    .from('calendar_connections')
    .update(field === 'last_error' ? { last_error: clean(message) } : { sync_error: clean(message) })
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
}

/** Token válido de esa persona; lo renueva si caduca. */
export async function getCalendarToken(workspaceId: string, userId: string): Promise<string> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('calendar_credentials')
    .select('token_ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new IntegrationError('No hay ninguna cuenta conectada. Conéctala en Ajustes.', 'not_connected')
  const tokens = decryptJson<OAuthTokens>(data.token_ciphertext, tokenKey())
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken
  const creds = providerCredentials('google_meet')
  if (!creds) throw new IntegrationError('La integración no está configurada en el servidor.', 'not_configured')
  if (!tokens.refreshToken) {
    await setError(workspaceId, userId, 'last_error', 'La sesión ha caducado. Vuelve a conectar la cuenta.')
    throw new IntegrationError('La sesión con la cuenta ha caducado. Vuelve a conectarla en Ajustes.', 'reconnect')
  }
  try {
    const fresh = await googleRefresh({ clientId: creds.clientId, clientSecret: creds.clientSecret, refreshToken: tokens.refreshToken })
    await db
      .from('calendar_credentials')
      .update({ token_ciphertext: encryptJson(fresh, tokenKey()), updated_at: new Date().toISOString() })
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId)
    return fresh.accessToken
  } catch (e) {
    if (e instanceof IntegrationError && e.code === 'reconnect') {
      await setError(workspaceId, userId, 'last_error', 'La cuenta de Google ya no da permiso. Vuelve a conectarla.')
      throw new IntegrationError('La cuenta ya no da permiso. Vuelve a conectarla en Ajustes.', 'reconnect')
    }
    throw e
  }
}

/**
 * Deja listo el calendario «Clases» de esa persona: reutiliza el que ya tenía
 * si sigue existiendo y, si no, lo crea.
 */
export async function ensureCalendar(workspaceId: string, userId: string, timezone: string) {
  const db = createAdminClient()
  const { data: conn } = await db
    .from('calendar_connections')
    .select('calendar_id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  const token = await getCalendarToken(workspaceId, userId)
  if (conn?.calendar_id && (await gcalCalendarExists(token, conn.calendar_id))) return conn.calendar_id
  const id = await gcalCreateCalendar(token, timezone)
  // Era otro calendario: lo copiado allí ya no cuenta.
  await db.from('calendar_events').delete().eq('workspace_id', workspaceId).eq('user_id', userId)
  const { error } = await db
    .from('calendar_connections')
    .update({ calendar_id: id })
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  return id
}

/** Marca que hay cambios por copiar (y crea el estado si es la primera conexión). */
export async function markCalendarDirty(workspaceId: string) {
  const { error } = await createAdminClient()
    .from('calendar_sync_state')
    .upsert({ workspace_id: workspaceId, dirty_at: new Date().toISOString() }, { onConflict: 'workspace_id' })
  if (error) throw new Error(error.message)
}

/**
 * Desconecta el Google de esa persona: borra el calendario «Clases» (es una
 * copia), retira el permiso y olvida la conexión. Sus clases pasan al
 * calendario principal si lo hay.
 */
export async function disconnectCalendar(workspaceId: string, userId: string) {
  const db = createAdminClient()
  const { data: conn } = await db
    .from('calendar_connections')
    .select('calendar_id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  if (!conn) return
  try {
    const { data } = await db
      .from('calendar_credentials')
      .select('token_ciphertext')
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId)
      .maybeSingle()
    if (data) {
      const tokens = decryptJson<OAuthTokens>(data.token_ciphertext, tokenKey())
      const token = await getCalendarToken(workspaceId, userId).catch(() => null)
      if (token && conn.calendar_id) await gcalDeleteCalendar(token, conn.calendar_id)
      await googleRevoke(tokens.refreshToken ?? tokens.accessToken)
    }
  } catch (e) {
    // "Lo mejor posible": se desconecta igualmente y se avisa en el registro.
    console.error('[calendario] no se pudo borrar el calendario o retirar el permiso', redactForLog(e))
  }
  const { error } = await db.from('calendar_connections').delete().eq('workspace_id', workspaceId).eq('user_id', userId)
  if (error) throw new Error(error.message)
  const { count } = await db.from('calendar_connections').select('user_id', { count: 'exact', head: true }).eq('workspace_id', workspaceId)
  if (count) await markCalendarDirty(workspaceId)
  else await db.from('calendar_sync_state').delete().eq('workspace_id', workspaceId)
}

// Estado para Ajustes ---------------------------------------------------------------

const INCOMPLETE = 'La conexión no se completó. Vuelve a conectar.'

export type CalendarConnectionStatus = {
  userId: string
  name: string
  email: string | null
  status: 'conectado' | 'error'
  lastError: string | null
  syncError: string | null
  lastSyncAt: string | null
  reminderMin: number | null
  isDefault: boolean
}

export type CalendarStatus = {
  configured: boolean
  missing: string[]
  mine: CalendarConnectionStatus | null
  /** Sólo cuenta maestra y gerencia: el resto del equipo. */
  others: CalendarConnectionStatus[]
  pending: boolean
}

export async function loadCalendarStatus(ctx: AdminContext): Promise<CalendarStatus> {
  const missing = calendarMissingEnv()
  const { data, error } = await ctx.supabase
    .from('calendar_connections')
    .select('user_id, account_email, connected_at, last_error, sync_error, last_sync_at, reminder_min, calendar_id')
    .eq('workspace_id', ctx.workspaceId)
    .order('connected_at')
  if (error) throw new Error(error.message)
  const conns = data ?? []
  let names = new Map<string, { name: string; seesAll: boolean }>()
  let pending = false
  if (conns.length && !missing.length) {
    const db = createAdminClient()
    const [members, state] = await Promise.all([
      db.from('workspace_members').select('user_id, display_name, role, disabled_at').eq('workspace_id', ctx.workspaceId),
      db.from('calendar_sync_state').select('dirty_at').eq('workspace_id', ctx.workspaceId).maybeSingle(),
    ])
    names = new Map(
      (members.data ?? []).map((m) => [
        m.user_id,
        { name: m.display_name ?? '', seesAll: !m.disabled_at && (m.role === 'owner' || m.role === 'manager') },
      ]),
    )
    pending = !!state.data?.dirty_at
  }
  const def = conns.find((c) => names.get(c.user_id)?.seesAll)
  const all: CalendarConnectionStatus[] = conns.map((c) => ({
    userId: c.user_id,
    name: names.get(c.user_id)?.name ?? '',
    email: c.account_email,
    // Sin calendario «Clases» la conexión no llegó a completarse.
    status: c.last_error || !c.calendar_id ? 'error' : 'conectado',
    lastError: c.last_error ?? (c.calendar_id ? null : INCOMPLETE),
    syncError: c.sync_error,
    lastSyncAt: c.last_sync_at,
    reminderMin: c.reminder_min,
    isDefault: c.user_id === def?.user_id,
  }))
  return {
    configured: !missing.length,
    missing,
    mine: all.find((c) => c.userId === ctx.userId) ?? null,
    others: ctx.seesAll ? all.filter((c) => c.userId !== ctx.userId) : [],
    pending,
  }
}

// Copia --------------------------------------------------------------------------------

const RECHECK_MS = 30 * 60_000
const LEASE_MS = 90_000
const WINDOW_DAYS = 200

export type CalendarSyncResult = {
  ran: boolean
  /** Ya está todo copiado (si no, se sigue en la próxima). */
  complete: boolean
  created: number
  deleted: number
  failed: number
}

const NOT_RUN: CalendarSyncResult = { ran: false, complete: false, created: 0, deleted: 0, failed: 0 }

/**
 * Compara las clases de hoy en adelante con lo copiado y aplica las
 * diferencias. Sin cambios pendientes sólo repasa cada 30 min (salvo `force`).
 * Se para al pasar `budgetMs` y sigue en la siguiente llamada.
 */
export async function syncCalendar(
  workspaceId: string,
  opts: { force?: boolean; budgetMs?: number } = {},
): Promise<CalendarSyncResult> {
  if (calendarMissingEnv().length) return NOT_RUN
  const db = createAdminClient()
  const started = Date.now()
  const budget = opts.budgetMs ?? 20_000
  const { data: state } = await db
    .from('calendar_sync_state')
    .select('dirty_at, last_run_at, running_until')
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (!state) return NOT_RUN
  if (!opts.force && !state.dirty_at && state.last_run_at && started - Date.parse(state.last_run_at) < RECHECK_MS) return NOT_RUN

  // Una sola copia a la vez por academia.
  const nowIso = new Date(started).toISOString()
  const { data: claimed } = await db
    .from('calendar_sync_state')
    .update({ running_until: new Date(started + LEASE_MS).toISOString() })
    .eq('workspace_id', workspaceId)
    .or(`running_until.is.null,running_until.lt.${nowIso}`)
    .select('dirty_at')
  if (!claimed?.length) return NOT_RUN
  const dirtyAt = claimed[0].dirty_at

  const result: CalendarSyncResult = { ran: true, complete: true, created: 0, deleted: 0, failed: 0 }
  const failedUsers = new Map<string, string>()
  try {
    const [{ data: ws }, { data: settings }, { data: conns }, { data: members }] = await Promise.all([
      db.from('workspaces').select('timezone').eq('id', workspaceId).single(),
      db.from('settings').select('default_meeting_url').eq('workspace_id', workspaceId).single(),
      db.from('calendar_connections').select('user_id, calendar_id, reminder_min, last_error, connected_at').eq('workspace_id', workspaceId).order('connected_at'),
      db.from('workspace_members').select('user_id, role, disabled_at').eq('workspace_id', workspaceId),
    ])
    const tz = ws?.timezone ?? 'Europe/Madrid'
    const active = new Map((members ?? []).filter((m) => !m.disabled_at).map((m) => [m.user_id, m.role]))
    const connections = (conns ?? []).filter((c) => c.calendar_id)
    const byUser = new Map(connections.map((c) => [c.user_id, c]))
    const usable = new Set(connections.filter((c) => !c.last_error).map((c) => c.user_id))
    // Calendario principal: la primera cuenta maestra o gerente que conectó.
    const main = connections.find((c) => {
      const r = active.get(c.user_id)
      return r === 'owner' || r === 'manager'
    })
    const target = (userId: string | undefined): CalTarget | null => {
      const c = userId ? byUser.get(userId) : undefined
      return c ? { userId: c.user_id, reminderMin: c.reminder_min } : null
    }
    const targetFor = (teacherId: string | null) =>
      (teacherId && active.has(teacherId) ? target(teacherId) : null) ?? target(main?.user_id)

    // Desde hoy (hora local) hasta ~6 meses.
    const today = todayIso(tz)
    const from = zonedToUtc(today, '00:00', tz).toISOString()
    const to = zonedToUtc(addDays(today, WINDOW_DAYS), '00:00', tz).toISOString()
    const cols = 'id, student_id, starts_at, ends_at, status, group_id, lesson_type, meeting_url'
    const [lessonsRes, linksRes] = await Promise.all([
      db.from('lessons').select(cols).eq('workspace_id', workspaceId).neq('status', 'cancelled').gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(3000),
      db.from('calendar_events').select('event_key, user_id, google_event_id, body_hash, lesson_ids').eq('workspace_id', workspaceId).gte('starts_at', from),
    ])
    if (lessonsRes.error) throw new Error(lessonsRes.error.message)
    if (linksRes.error) throw new Error(linksRes.error.message)
    const lessons: CalLesson[] = lessonsRes.data ?? []
    const links = linksRes.data ?? []

    // Clases copiadas que se han movido a antes de hoy: siguen en Google (se actualizan, no se borran).
    const seen = new Set(lessons.map((l) => l.id))
    const moved = [...new Set(links.flatMap((l) => l.lesson_ids).filter((id) => !seen.has(id)))]
    for (let i = 0; i < moved.length; i += 200) {
      const { data } = await db.from('lessons').select(cols).eq('workspace_id', workspaceId).neq('status', 'cancelled').in('id', moved.slice(i, i + 200))
      lessons.push(...(data ?? []))
    }

    const studentIds = [...new Set(lessons.map((l) => l.student_id))]
    const students = new Map<string, CalStudent>()
    for (let i = 0; i < studentIds.length; i += 200) {
      const { data, error } = await db
        .from('students')
        .select('id, first_name, last_name, meeting_url, teacher_id')
        .eq('workspace_id', workspaceId)
        .in('id', studentIds.slice(i, i + 200))
      if (error) throw new Error(error.message)
      for (const s of data ?? []) students.set(s.id, s)
    }

    const desired = buildDesiredEvents({
      lessons,
      students,
      defaultMeetingUrl: settings?.default_meeting_url ?? null,
      timezone: tz,
      siteUrl: getSiteUrl(),
      targetFor,
    })
    const plan = planCalendarSync(desired, links, usable)

    const tokens = new Map<string, string>()
    const token = async (userId: string) => {
      const t = tokens.get(userId) ?? (await getCalendarToken(workspaceId, userId))
      tokens.set(userId, t)
      return t
    }

    for (const op of plan.ops) {
      if (Date.now() - started > budget) {
        result.complete = false
        break
      }
      const userId = op.userId
      // Dejó de funcionar durante esta copia (reconectar / calendario nuevo).
      if (!usable.has(userId) || (op.op === 'upsert' && op.moveFrom && !usable.has(op.moveFrom.userId))) continue
      try {
        const cal = byUser.get(userId)!.calendar_id!
        if (op.op === 'delete') {
          await gcalDeleteEvent(await token(userId), cal, op.eventId)
          await db.from('calendar_events').delete().eq('workspace_id', workspaceId).eq('event_key', op.key)
          result.deleted++
        } else {
          if (op.moveFrom) {
            await gcalDeleteEvent(await token(op.moveFrom.userId), byUser.get(op.moveFrom.userId)!.calendar_id!, op.moveFrom.eventId)
          }
          await gcalUpsertEvent(await token(userId), cal, op.event.eventId, op.event.body)
          const { error } = await db.from('calendar_events').upsert(
            {
              workspace_id: workspaceId,
              event_key: op.event.key,
              user_id: userId,
              google_event_id: op.event.eventId,
              lesson_ids: op.event.lessonIds,
              starts_at: op.event.startsAt,
              body_hash: op.event.hash,
              synced_at: new Date().toISOString(),
            },
            { onConflict: 'workspace_id,event_key' },
          )
          if (error) throw new Error(error.message)
          result.created++
        }
      } catch (e) {
        result.complete = false
        result.failed++
        const reconnect = e instanceof IntegrationError && e.code === 'reconnect'
        if (e instanceof CalendarError && e.kind === 'rate_limit') break
        if (e instanceof CalendarError && e.kind === 'gone') {
          // Lo borraron en Google: se crea otro y se vuelve a copiar todo lo suyo.
          usable.delete(userId)
          try {
            await ensureCalendar(workspaceId, userId, tz)
          } catch (e2) {
            failedUsers.set(userId, e2 instanceof Error ? e2.message : String(e2))
          }
          continue
        }
        if (reconnect) {
          usable.delete(userId)
          if (e instanceof CalendarError) await setError(workspaceId, userId, 'last_error', e.message)
          continue
        }
        failedUsers.set(userId, e instanceof Error ? e.message : String(e))
        console.error('[calendario]', redactForLog(e))
      }
    }
    // Lo que espera a que alguien reconecte no deja la copia "pendiente": al
    // reconectar se vuelve a marcar y se copia entonces.
  } catch (e) {
    result.complete = false
    console.error('[calendario]', redactForLog(e))
  } finally {
    const done = new Date().toISOString()
    // Si ha llegado algún cambio durante la copia, dirty_at ya no coincide y sigue pendiente.
    if (result.complete && dirtyAt)
      await db.from('calendar_sync_state').update({ dirty_at: null }).eq('workspace_id', workspaceId).eq('dirty_at', dirtyAt)
    await db.from('calendar_sync_state').update({ last_run_at: done, running_until: null }).eq('workspace_id', workspaceId)
    for (const [userId, msg] of failedUsers) await setError(workspaceId, userId, 'sync_error', msg)
    if (result.complete)
      await db
        .from('calendar_connections')
        .update({ last_sync_at: done, sync_error: null })
        .eq('workspace_id', workspaceId)
        .is('last_error', null)
  }
  return result
}

/** Después de responder: copia lo pendiente sin hacer esperar a la profesora. */
export function scheduleCalendarSync(workspaceId: string) {
  if (calendarMissingEnv().length) return
  after(async () => {
    try {
      await syncCalendar(workspaceId)
    } catch (e) {
      console.error('[calendario]', redactForLog(e))
    }
  })
}

/**
 * Al borrar los datos personales de un alumno: se quitan de Google todos los
 * eventos de sus clases (también los pasados), porque llevan su nombre.
 */
export async function forgetStudentCalendarEvents(workspaceId: string, studentId: string) {
  if (calendarMissingEnv().length) return
  const db = createAdminClient()
  const { data: lessons } = await db.from('lessons').select('id').eq('workspace_id', workspaceId).eq('student_id', studentId)
  const ids = (lessons ?? []).map((l) => l.id)
  if (!ids.length) return
  const { data: links } = await db
    .from('calendar_events')
    .select('event_key, user_id, google_event_id')
    .eq('workspace_id', workspaceId)
    .overlaps('lesson_ids', ids)
  const { data: conns } = await db.from('calendar_connections').select('user_id, calendar_id').eq('workspace_id', workspaceId)
  const cal = new Map((conns ?? []).map((c) => [c.user_id, c.calendar_id]))
  for (const l of links ?? []) {
    try {
      const calendarId = cal.get(l.user_id)
      if (calendarId) await gcalDeleteEvent(await getCalendarToken(workspaceId, l.user_id), calendarId, l.google_event_id)
      await db.from('calendar_events').delete().eq('workspace_id', workspaceId).eq('event_key', l.event_key)
    } catch (e) {
      console.error('[calendario] no se pudo borrar un evento del alumno borrado', redactForLog(e))
    }
  }
}
