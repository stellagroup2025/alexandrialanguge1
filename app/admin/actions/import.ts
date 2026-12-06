'use server'

import { z } from 'zod'
import { createSeries } from '@/lib/admin/series'
import { getI18n } from '@/lib/i18n/server'
import { cents, duration, fail, hhmm, isoDate, optionalText, optionalUrl, runAction, uuid, type ActionResult } from './shared'

/**
 * Importar del calendario de Google lo que la profesora ha revisado y
 * marcado. Se puede repetir sin duplicar: reutiliza alumnos con el mismo
 * nombre o email y no vuelve a crear horarios ni clases que ya existen.
 */
const instant = z.string().datetime({ offset: true, message: 'Fecha no válida' })

const groupSchema = z.object({
  /** Alumno ya existente al que asignar las clases; si no, se crea uno nuevo. */
  studentId: uuid.optional().nullable(),
  firstName: z.string().trim().min(1, 'Falta el nombre de algún alumno').max(80),
  lastName: z.string().trim().max(120).default(''),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Email no válido'),
  meetingUrl: optionalUrl,
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional().nullable(),
  /** Descripción de sus eventos en Google: va a sus notas privadas. */
  notes: optionalText(4000),
  series: z
    .array(
      z.object({
        weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
        time: hhmm,
        intervalWeeks: z.number().int().min(1).max(8),
        startsOn: isoDate,
        until: isoDate.nullable(),
        durationMin: duration,
        exceptions: z
          .array(
            z.object({
              originalStart: instant,
              replacement: z.object({ start: instant, durationMin: duration }).nullable(),
            }),
          )
          .max(200),
      }),
    )
    .max(10),
  singles: z.array(z.object({ start: instant, durationMin: duration })).max(300),
})

const importSchema = z.object({
  priceCents: cents,
  /** Sólo cuenta maestra y gerencia: a quién se asignan los alumnos nuevos. */
  teacherId: uuid.optional().nullable(),
  groups: z.array(groupSchema).min(1).max(20),
})

export type ImportResult = ActionResult<{ students: number; reused: number; completed: number; lessons: number; alreadyThere: number }>

type Existing = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  meeting_url: string | null
  level: string | null
  private_notes: string | null
}

const lower = (v: string | null | undefined) => (v ?? '').trim().toLowerCase()

export async function importCalendarAction(input: z.input<typeof importSchema>): Promise<ImportResult> {
  return runAction(importSchema, input, async (ctx, d) => {
    let students = 0
    let reused = 0
    let completed = 0
    let lessons = 0
    let alreadyThere = 0

    for (const g of d.groups) {
      const duration0 = g.series[0]?.durationMin ?? g.singles[0]?.durationMin ?? ctx.settings.default_duration_min

      // 1. Alumno: el elegido, uno que ya exista (mismo enlace de videollamada,
      //    email o nombre), o uno nuevo.
      const fields = 'id, first_name, last_name, email, meeting_url, level, private_notes'
      let existing: Existing | null = null
      if (g.studentId) {
        const { data } = await ctx.supabase.from('students').select(fields).eq('id', g.studentId).eq('workspace_id', ctx.workspaceId).maybeSingle()
        if (!data) {
          const { t } = await getI18n()
          return { ok: false, error: t('No se encuentra el alumno elegido para «{name}».', { name: g.firstName }) }
        }
        existing = data
      } else {
        const { data: all } = await ctx.supabase.from('students').select(fields).eq('workspace_id', ctx.workspaceId).neq('status', 'archived')
        const list = all ?? []
        existing =
          (g.meetingUrl && list.find((s) => s.meeting_url === g.meetingUrl)) ||
          (g.email && list.find((s) => lower(s.email) === g.email)) ||
          list.find((s) => lower(s.first_name) === lower(g.firstName) && lower(s.last_name) === lower(g.lastName)) ||
          null
      }

      let studentId: string
      if (existing) {
        studentId = existing.id
        reused++
        // Completa lo que le falte; nunca cambia lo que ya tiene.
        const fill: Partial<Existing> = {}
        if (!existing.last_name && g.lastName && lower(existing.first_name) === lower(g.firstName)) fill.last_name = g.lastName
        if (!existing.email && g.email) fill.email = g.email
        if (!existing.meeting_url && g.meetingUrl) fill.meeting_url = g.meetingUrl
        if (!existing.level && g.level) fill.level = g.level
        if (!existing.private_notes && g.notes) fill.private_notes = g.notes
        if (Object.keys(fill).length) {
          const { error } = await ctx.supabase.from('students').update(fill).eq('id', studentId).eq('workspace_id', ctx.workspaceId)
          if (error) return fail(error)
          completed++
        }
      } else {
        const { data: created, error } = await ctx.supabase
          .from('students')
          .insert({
            workspace_id: ctx.workspaceId,
            first_name: g.firstName,
            last_name: g.lastName,
            email: g.email,
            meeting_url: g.meetingUrl,
            level: g.level ?? null,
            private_notes: g.notes,
            default_price_cents: d.priceCents,
            default_duration_min: duration0,
            billing_mode: 'per_lesson',
            status: 'active',
            ...(ctx.seesAll && d.teacherId ? { teacher_id: d.teacherId } : {}),
          })
          .select('id')
          .single()
        if (error || !created) return fail(error)
        studentId = created.id
        students++
      }

      // 2. Horarios fijos (si ya hay uno igual, no se duplica).
      for (const s of g.series) {
        const weekdays = [...new Set(s.weekdays)].sort()
        const { data: rules } = await ctx.supabase
          .from('recurrence_rules')
          .select('weekdays, local_time, interval_weeks')
          .eq('student_id', studentId)
          .eq('active', true)
        const exists = (rules ?? []).some(
          (r) => r.local_time.slice(0, 5) === s.time && r.interval_weeks === s.intervalWeeks && r.weekdays.some((w: number) => weekdays.includes(w)),
        )
        if (exists) {
          alreadyThere++
          continue
        }
        const r = await createSeries(
          ctx,
          {
            studentId,
            freq: s.intervalWeeks === 1 ? 'weekly' : s.intervalWeeks === 2 ? 'biweekly' : 'custom',
            intervalWeeks: s.intervalWeeks,
            weekdays,
            time: s.time,
            startsOn: s.startsOn,
            until: s.until,
            durationMin: s.durationMin,
            priceCents: d.priceCents,
            lessonType: 'Individual',
          },
          { checkOverlaps: false },
        )
        if (!r.ok) {
          const { t } = await getI18n()
          return { ok: false, error: `${g.firstName}: ${t(r.error)}` }
        }
        lessons += r.created ?? 0

        // Clases de la serie que en Google estaban quitadas o movidas.
        for (const x of s.exceptions) {
          const { data: removed, error } = await ctx.supabase
            .from('lessons')
            .delete()
            .eq('series_id', r.ruleId!)
            .eq('original_start', x.originalStart)
            .eq('status', 'scheduled')
            .select('id')
          if (error) return fail(error)
          lessons -= removed?.length ?? 0
          if (x.replacement && removed?.length) {
            const start = new Date(x.replacement.start)
            const { error: e2 } = await ctx.supabase.from('lessons').insert({
              workspace_id: ctx.workspaceId,
              student_id: studentId,
              starts_at: start.toISOString(),
              ends_at: new Date(start.getTime() + x.replacement.durationMin * 60000).toISOString(),
              duration_min: x.replacement.durationMin,
              price_cents: d.priceCents,
              lesson_type: 'Individual',
            })
            if (e2) return fail(e2)
            lessons++
          }
        }
      }

      // 3. Clases sueltas (si ya hay una a esa hora, no se duplica).
      if (g.singles.length) {
        const starts = g.singles.map((x) => new Date(x.start).toISOString())
        const { data: existing } = await ctx.supabase
          .from('lessons')
          .select('starts_at')
          .eq('student_id', studentId)
          .in('starts_at', starts)
        const taken = new Set((existing ?? []).map((l) => new Date(l.starts_at).toISOString()))
        const rows = g.singles
          .filter((x) => !taken.has(new Date(x.start).toISOString()))
          .map((x) => {
            const start = new Date(x.start)
            return {
              workspace_id: ctx.workspaceId,
              student_id: studentId,
              starts_at: start.toISOString(),
              ends_at: new Date(start.getTime() + x.durationMin * 60000).toISOString(),
              duration_min: x.durationMin,
              price_cents: d.priceCents,
              lesson_type: 'Individual',
            }
          })
        alreadyThere += g.singles.length - rows.length
        if (rows.length) {
          const { error } = await ctx.supabase.from('lessons').insert(rows)
          if (error) return fail(error)
          lessons += rows.length
        }
      }
    }
    return { ok: true, students, reused, completed, lessons, alreadyThere }
  })
}
