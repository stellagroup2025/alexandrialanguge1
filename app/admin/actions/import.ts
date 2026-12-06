'use server'

import { z } from 'zod'
import { createSeries } from '@/lib/admin/series'
import { cents, duration, fail, hhmm, isoDate, optionalUrl, runAction, uuid, type ActionResult } from './shared'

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

export type ImportResult = ActionResult<{ students: number; reused: number; lessons: number; alreadyThere: number }>

export async function importCalendarAction(input: z.input<typeof importSchema>): Promise<ImportResult> {
  return runAction(importSchema, input, async (ctx, d) => {
    let students = 0
    let reused = 0
    let lessons = 0
    let alreadyThere = 0

    for (const g of d.groups) {
      const duration0 = g.series[0]?.durationMin ?? g.singles[0]?.durationMin ?? ctx.settings.default_duration_min

      // 1. Alumno: el elegido, uno igual que ya exista, o uno nuevo.
      let studentId = g.studentId ?? null
      if (studentId) {
        const { data } = await ctx.supabase.from('students').select('id').eq('id', studentId).eq('workspace_id', ctx.workspaceId).maybeSingle()
        if (!data) return { ok: false, error: `No se encuentra el alumno elegido para «${g.firstName}».` }
        reused++
      } else {
        const { data: same } = await ctx.supabase
          .from('students')
          .select('id, first_name, last_name, email')
          .eq('workspace_id', ctx.workspaceId)
          .neq('status', 'archived')
          .ilike('first_name', g.firstName.replace(/[\\%_]/g, (c) => `\\${c}`))
        const match = (same ?? []).find(
          (s) => (g.email && s.email === g.email) || (s.last_name ?? '').toLowerCase() === g.lastName.toLowerCase(),
        )
        if (match) {
          studentId = match.id
          reused++
        } else {
          const { data: created, error } = await ctx.supabase
            .from('students')
            .insert({
              workspace_id: ctx.workspaceId,
              first_name: g.firstName,
              last_name: g.lastName,
              email: g.email,
              meeting_url: g.meetingUrl,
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
        if (!r.ok) return { ok: false, error: `${g.firstName}: ${r.error}` }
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
              student_id: studentId!,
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
    return { ok: true, students, reused, lessons, alreadyThere }
  })
}
