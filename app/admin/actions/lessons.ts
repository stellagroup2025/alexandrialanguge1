'use server'

import { z } from 'zod'
import { addDays, formatTime, isoWeekday, zonedParts, zonedToUtc } from '@/lib/admin/dates'
import { FINISH_OPTIONS } from '@/lib/admin/labels'
import { getI18n } from '@/lib/i18n/server'
import {
  cents,
  duration,
  fail,
  hhmm,
  idemKey,
  isoDate,
  optionalText,
  optionalUrl,
  reason,
  runAction,
  uuid,
  type ActionResult,
} from './shared'
import { createSeries } from '@/lib/admin/series'

// ---------------------------------------------------------------------------
// Finalizar clase (operación transaccional e idempotente en la base de datos)
// ---------------------------------------------------------------------------
const finishSchema = z.object({
  lessonId: uuid,
  option: z.enum(FINISH_OPTIONS.map((o) => o.value) as [string, ...string[]]),
  durationMin: duration,
  priceCents: cents,
  notes: optionalText(4000),
  idempotencyKey: idemKey,
})

export type FinishResult = ActionResult<{ warnings: string[]; openCents: number; sessionsRemaining: number | null }>

export async function finishLessonAction(input: z.input<typeof finishSchema>): Promise<FinishResult> {
  return runAction(finishSchema, input, async (ctx, d) => {
    const { data, error } = await ctx.supabase.rpc('finish_lesson', {
      p_lesson_id: d.lessonId,
      p_option: d.option,
      p_duration_min: d.durationMin,
      p_price_cents: d.priceCents,
      p_notes: d.notes ?? undefined,
      p_idempotency_key: d.idempotencyKey,
    })
    if (error) return fail(error)
    const r = (data ?? {}) as { warnings?: string[]; open_cents?: number; sessions_remaining?: number | null; status?: string }
    const warnings = [...(r.warnings ?? [])]
    if (r.status === 'already_completed') warnings.push('already_completed')
    return { ok: true, warnings, openCents: r.open_cents ?? 0, sessionsRemaining: r.sessions_remaining ?? null }
  })
}

export async function reopenLessonAction(input: { lessonId: string; reason: string }) {
  return runAction(z.object({ lessonId: uuid, reason }), input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('reopen_lesson', { p_lesson_id: d.lessonId, p_reason: d.reason })
    return error ? fail(error) : { ok: true }
  })
}

// ---------------------------------------------------------------------------
// Confirmación, cancelación y borrado
// ---------------------------------------------------------------------------
export async function setConfirmationAction(input: { lessonId: string; status: string }) {
  const schema = z.object({
    lessonId: uuid,
    status: z.enum(['unconfirmed', 'confirmed', 'declined', 'change_requested']),
  })
  return runAction(schema, input, async (ctx, d) => {
    const { data, error } = await ctx.supabase
      .from('lessons')
      .update({
        confirmation_status: d.status,
        confirmed_at: d.status === 'confirmed' ? new Date().toISOString() : null,
      })
      .eq('id', d.lessonId)
      .eq('workspace_id', ctx.workspaceId)
      .select('id')
    if (error) return fail(error)
    if (!data?.length) return { ok: false, error: 'No se puede modificar una clase ya realizada.' }
    return { ok: true }
  })
}

export async function cancelLessonAction(input: { lessonId: string; reason?: string; scope: 'single' | 'series' }) {
  const schema = z.object({
    lessonId: uuid,
    reason: optionalText(500),
    scope: z.enum(['single', 'series']),
  })
  return runAction(schema, input, async (ctx, d) => {
    const { data: lesson, error: e1 } = await ctx.supabase
      .from('lessons')
      .select('id, status, series_id, starts_at')
      .eq('id', d.lessonId)
      .single()
    if (e1 || !lesson) return fail(e1)
    if (lesson.status === 'completed') return { ok: false, error: 'La clase ya está realizada. Reábrela antes si es un error.' }

    const { error } = await ctx.supabase
      .from('lessons')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), cancel_reason: d.reason })
      .eq('id', d.lessonId)
    if (error) return fail(error)

    if (d.scope === 'series' && lesson.series_id) {
      const from = addDays(zonedParts(lesson.starts_at, ctx.timezone).date, 1)
      const { error: e2 } = await ctx.supabase.rpc('end_series', { p_rule_id: lesson.series_id, p_from: from })
      if (e2) return fail(e2)
    }
    return { ok: true }
  })
}

export async function deleteLessonAction(input: { lessonId: string }) {
  return runAction(z.object({ lessonId: uuid }), input, async (ctx, d) => {
    const { data, error } = await ctx.supabase
      .from('lessons')
      .delete()
      .eq('id', d.lessonId)
      .eq('status', 'scheduled')
      .select('id')
    if (error) return fail(error)
    if (!data?.length) return { ok: false, error: 'Sólo se pueden eliminar clases programadas.' }
    return { ok: true }
  })
}

// ---------------------------------------------------------------------------
// Crear / editar / reprogramar / duplicar
// ---------------------------------------------------------------------------
const saveSchema = z
  .object({
    id: uuid.optional().nullable(),
    studentId: uuid,
    date: isoDate,
    time: hhmm,
    durationMin: duration,
    priceCents: cents,
    lessonType: z.string().trim().min(1).max(60).default('Individual'),
    meetingUrl: optionalUrl,
    notes: optionalText(4000),
    scope: z.enum(['single', 'future']).default('single'),
    repeat: z
      .object({
        freq: z.enum(['none', 'weekly', 'biweekly', 'custom']),
        intervalWeeks: z.number().int().min(1).max(8).default(1),
        weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
        until: isoDate.optional().nullable(),
      })
      .default({ freq: 'none', intervalWeeks: 1, weekdays: [] }),
    force: z.boolean().default(false),
  })
  .refine((d) => d.repeat.freq === 'none' || !d.repeat.until || d.repeat.until >= d.date, {
    message: 'La fecha de fin debe ser posterior al inicio',
  })

import type { SaveLessonResult } from '@/lib/admin/series'

export async function saveLessonAction(input: z.input<typeof saveSchema>): Promise<SaveLessonResult> {
  return runAction(saveSchema, input, async (ctx, d) => {
    const startsAt = zonedToUtc(d.date, d.time, ctx.timezone)
    const endsAt = new Date(startsAt.getTime() + d.durationMin * 60000)

    // Comprobación de solapes (aviso, no bloqueo: la profesora decide).
    if (!d.force && d.repeat.freq === 'none') {
      let q = ctx.supabase
        .from('lessons')
        .select('id, starts_at, students(first_name, last_name)')
        .eq('workspace_id', ctx.workspaceId)
        .in('status', ['scheduled', 'completed'])
        .lt('starts_at', endsAt.toISOString())
        .gt('ends_at', startsAt.toISOString())
      if (d.id) q = q.neq('id', d.id)
      const { data: overlaps } = await q
      if (overlaps && overlaps.length > 0) {
        const { t } = await getI18n()
        return {
          ok: false,
          code: 'overlap',
          error: t('Se solapa con {list}.', {
            list: overlaps
              .map((o) => `${o.students?.first_name ?? t('otra clase')} (${formatTime(o.starts_at, ctx.timezone)})`)
              .join(', '),
          }),
        }
      }
    }

    // Edición de una serie "desde esta clase en adelante".
    if (d.id && d.scope === 'future') {
      const { error } = await ctx.supabase.rpc('split_series', {
        p_lesson_id: d.id,
        p_weekdays: d.repeat.weekdays.length ? d.repeat.weekdays : [isoWeekday(d.date)],
        p_local_time: d.time,
        p_duration_min: d.durationMin,
        p_price_cents: d.priceCents,
        p_lesson_type: d.lessonType,
        p_until: d.repeat.until ?? undefined,
      })
      return error ? fail(error) : { ok: true }
    }

    // Edición/reprogramación de una sola clase.
    if (d.id) {
      const { data, error } = await ctx.supabase
        .from('lessons')
        .update({
          student_id: d.studentId,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          duration_min: d.durationMin,
          price_cents: d.priceCents,
          lesson_type: d.lessonType,
          meeting_url: d.meetingUrl,
          notes: d.notes,
          // Si se mueve, la confirmación anterior deja de valer.
          confirmation_status: 'unconfirmed',
          confirmed_at: null,
        })
        .eq('id', d.id)
        .eq('workspace_id', ctx.workspaceId)
        .select('id')
      if (error) return fail(error)
      if (!data?.length) return { ok: false, error: 'No se puede editar una clase ya realizada.' }
      return { ok: true }
    }

    // Nueva clase suelta.
    if (d.repeat.freq === 'none') {
      const { error } = await ctx.supabase.from('lessons').insert({
        workspace_id: ctx.workspaceId,
        student_id: d.studentId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        duration_min: d.durationMin,
        price_cents: d.priceCents,
        lesson_type: d.lessonType,
        meeting_url: d.meetingUrl,
        notes: d.notes,
      })
      return error ? fail(error) : { ok: true, created: 1 }
    }

    // Nueva serie recurrente.
    return createSeries(ctx, {
      studentId: d.studentId,
      freq: d.repeat.freq,
      intervalWeeks: d.repeat.intervalWeeks,
      weekdays: d.repeat.weekdays.length ? d.repeat.weekdays : [isoWeekday(d.date)],
      time: d.time,
      startsOn: d.date,
      until: d.repeat.until ?? null,
      durationMin: d.durationMin,
      priceCents: d.priceCents,
      lessonType: d.lessonType,
    })
  })
}

export async function endSeriesAction(input: { ruleId: string; fromDate: string }) {
  return runAction(z.object({ ruleId: uuid, fromDate: isoDate }), input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('end_series', { p_rule_id: d.ruleId, p_from: d.fromDate })
    return error ? fail(error) : { ok: true }
  })
}

// ---------------------------------------------------------------------------
// Clase en grupo: una clase por alumno, enlazadas por group_id
// ---------------------------------------------------------------------------
const groupSchema = z
  .object({
    studentIds: z.array(uuid).min(2, 'Elige al menos dos alumnos').max(30),
    date: isoDate,
    time: hhmm,
    durationMin: duration,
    priceCents: cents,
    lessonType: z.string().trim().min(1).max(60).default('Grupo'),
    meetingUrl: optionalUrl,
    repeat: z
      .object({
        freq: z.enum(['none', 'weekly', 'biweekly', 'custom']),
        intervalWeeks: z.number().int().min(1).max(8).default(1),
        weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
        until: isoDate.optional().nullable(),
      })
      .default({ freq: 'none', intervalWeeks: 1, weekdays: [] }),
    force: z.boolean().default(false),
  })
  .refine((d) => d.repeat.freq === 'none' || !d.repeat.until || d.repeat.until >= d.date, {
    message: 'La fecha de fin debe ser posterior al inicio',
  })

export async function saveGroupLessonAction(input: z.input<typeof groupSchema>): Promise<SaveLessonResult> {
  return runAction(groupSchema, input, async (ctx, d) => {
    const ids = [...new Set(d.studentIds)]
    if (ids.length < 2) return { ok: false, error: 'Elige al menos dos alumnos.' }
    const startsAt = zonedToUtc(d.date, d.time, ctx.timezone)
    const endsAt = new Date(startsAt.getTime() + d.durationMin * 60000)

    // Solapes con otras clases (aviso, no bloqueo), como en una clase normal.
    if (!d.force && d.repeat.freq === 'none') {
      const { data: overlaps } = await ctx.supabase
        .from('lessons')
        .select('id, starts_at, students(first_name)')
        .eq('workspace_id', ctx.workspaceId)
        .in('status', ['scheduled', 'completed'])
        .lt('starts_at', endsAt.toISOString())
        .gt('ends_at', startsAt.toISOString())
      if (overlaps && overlaps.length > 0) {
        const { t } = await getI18n()
        return {
          ok: false,
          code: 'overlap',
          error: t('Se solapa con {list}.', {
            list: overlaps
              .map((o) => `${o.students?.first_name ?? t('otra clase')} (${formatTime(o.starts_at, ctx.timezone)})`)
              .join(', '),
          }),
        }
      }
    }

    const groupId = crypto.randomUUID()

    if (d.repeat.freq === 'none') {
      const { error } = await ctx.supabase.from('lessons').insert(
        ids.map((studentId) => ({
          workspace_id: ctx.workspaceId,
          student_id: studentId,
          group_id: groupId,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          duration_min: d.durationMin,
          price_cents: d.priceCents,
          lesson_type: d.lessonType,
          meeting_url: d.meetingUrl,
        })),
      )
      return error ? fail(error) : { ok: true, created: ids.length }
    }

    // Serie de grupo: una serie por alumno con el mismo group_id.
    let created = 0
    for (const studentId of ids) {
      const r = await createSeries(
        ctx,
        {
          studentId,
          freq: d.repeat.freq,
          intervalWeeks: d.repeat.intervalWeeks,
          weekdays: d.repeat.weekdays.length ? d.repeat.weekdays : [isoWeekday(d.date)],
          time: d.time,
          startsOn: d.date,
          until: d.repeat.until ?? null,
          durationMin: d.durationMin,
          priceCents: d.priceCents,
          lessonType: d.lessonType,
          groupId,
        },
        { checkOverlaps: false },
      )
      if (!r.ok) {
        if (!created) return r
        const { t } = await getI18n()
        return { ok: false, error: t('Se crearon {created} clases, pero falló una serie: {error}', { created, error: t(r.error) }) }
      }
      created += r.created ?? 0
    }
    return { ok: true, created }
  })
}
