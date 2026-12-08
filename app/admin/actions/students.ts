'use server'

import { STUDENT_COLORS, pickStudentColor } from '@/lib/admin/student-colors'
import { z } from 'zod'
import { normalizePhone } from '@/lib/admin/whatsapp'
import { createSeries } from '@/lib/admin/series'
import { todayIso } from '@/lib/admin/dates'
import { dbErrorMessage } from '@/lib/admin/errors'
import { createStudentRoom, integrationErrorMessage } from '@/lib/integrations/service'
import { forgetStudentCalendarEvents } from '@/lib/integrations/calendar-sync'
import { after } from 'next/server'
import { PROVIDER_LABEL } from '@/lib/integrations/config'
import { getI18n } from '@/lib/i18n/server'
import { cents, duration, fail, hhmm, isoDate, optionalText, optionalUrl, runAction, uuid } from './shared'

const phone = z
  .string()
  .trim()
  .max(30)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))

const studentSchema = z.object({
  id: uuid.optional().nullable(),
  firstName: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  lastName: z.string().trim().max(120).default(''),
  phone,
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v !== null, 'El email es obligatorio (del alumno o de la familia).')
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Email no válido'),
  /** Municipio del colegio, para avisar de sus fiestas locales. */
  schoolTown: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : v || null)),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional().nullable(),
  /** Color en el calendario; null = automático (se le reparte el menos usado). */
  color: z.enum(STUDENT_COLORS).optional().nullable(),
  goals: optionalText(2000),
  defaultPriceCents: cents,
  defaultDurationMin: duration,
  billingMode: z.enum(['per_lesson', 'monthly_settlement', 'monthly_fixed', 'package']),
  monthlyFeeCents: cents.optional().nullable(),
  preferredPaymentMethod: z.enum(['bizum', 'cash', 'transfer', 'card', 'other']).optional().nullable(),
  meetingUrl: optionalUrl,
  privateNotes: optionalText(8000),
  payerName: optionalText(160),
  payerPhone: phone,
  status: z.enum(['active', 'paused', 'archived']).default('active'),
  /** Sólo cuenta maestra y gerencia (la base de datos lo vuelve a comprobar). */
  teacherId: uuid.optional().nullable(),
  schedule: z
    .object({
      freq: z.enum(['weekly', 'biweekly', 'custom']),
      intervalWeeks: z.number().int().min(1).max(8).default(1),
      weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Elige al menos un día').max(7),
      time: hhmm,
      startsOn: isoDate,
      lessonType: z.string().trim().min(1).max(60).default('Individual'),
    })
    .optional()
    .nullable(),
})

export type SaveStudentResult =
  | { ok: true; id: string; created?: number; overlaps?: { name: string; time: string }[]; room?: string }
  | { ok: false; error: string; code?: string }

export async function saveStudentAction(input: z.input<typeof studentSchema>): Promise<SaveStudentResult> {
  return runAction(studentSchema, input, async (ctx, d) => {
    const cc = ctx.settings.default_country_code
    const phoneE164 = d.phone ? normalizePhone(d.phone, cc) : null
    if (d.phone && !phoneE164) return { ok: false, error: 'Teléfono no válido. Usa el formato +34 600 000 000.' }
    const payerPhone = d.payerPhone ? normalizePhone(d.payerPhone, cc) : null
    if (d.payerPhone && !payerPhone) return { ok: false, error: 'Teléfono del responsable no válido.' }
    if (d.billingMode === 'monthly_fixed' && !d.monthlyFeeCents) {
      return { ok: false, error: 'Indica el importe de la mensualidad.' }
    }

    // Color automático: el menos usado entre los demás alumnos que no están
    // archivados, para que no se repitan mientras haya colores libres.
    let color = d.color
    if (color === null || (color === undefined && !d.id)) {
      let q = ctx.supabase.from('students').select('id, color').eq('workspace_id', ctx.workspaceId).neq('status', 'archived')
      if (d.id) q = q.neq('id', d.id)
      const { data: others, error: othersError } = await q
      if (othersError) return fail(othersError)
      color = pickStudentColor(others ?? [])
    }

    const row = {
      first_name: d.firstName,
      last_name: d.lastName,
      phone: phoneE164,
      email: d.email,
      level: d.level ?? null,
      goals: d.goals,
      default_price_cents: d.defaultPriceCents,
      default_duration_min: d.defaultDurationMin,
      billing_mode: d.billingMode,
      monthly_fee_cents: d.billingMode === 'monthly_fixed' ? (d.monthlyFeeCents ?? null) : null,
      preferred_payment_method: d.preferredPaymentMethod ?? null,
      meeting_url: d.meetingUrl,
      private_notes: d.privateNotes,
      payer_name: d.payerName,
      payer_phone: payerPhone,
      ...(d.schoolTown !== undefined ? { school_town: d.schoolTown } : {}),
      ...(color !== undefined ? { color } : {}),
      ...(ctx.seesAll && d.teacherId !== undefined ? { teacher_id: d.teacherId } : {}),
    }

    if (d.id) {
      const { error } = await ctx.supabase.from('students').update(row).eq('id', d.id).eq('workspace_id', ctx.workspaceId)
      return error ? fail(error) : { ok: true, id: d.id }
    }

    // Duplicados: mismo teléfono en un alumno no archivado.
    if (phoneE164) {
      const { data: dup } = await ctx.supabase
        .from('students')
        .select('id, first_name, last_name')
        .eq('workspace_id', ctx.workspaceId)
        .eq('phone', phoneE164)
        .neq('status', 'archived')
        .maybeSingle()
      if (dup) {
        const { t } = await getI18n()
        return { ok: false, error: t('Ya existe un alumno con ese teléfono: {name}.', { name: `${dup.first_name} ${dup.last_name}` }) }
      }
    }

    const { data: created, error } = await ctx.supabase
      .from('students')
      .insert({ ...row, workspace_id: ctx.workspaceId, status: 'active' })
      .select('id')
      .single()
    if (error || !created) return fail(error)

    // Sala de videollamada automática (si está activada en Ajustes). Si falla,
    // el alumno queda creado igualmente y se avisa.
    let room: string | undefined
    const auto = ctx.settings.auto_meeting_provider
    if (auto && !d.meetingUrl) {
      const { t } = await getI18n()
      try {
        await createStudentRoom(ctx, created.id, auto)
        room = t('Sala de {provider} creada.', { provider: PROVIDER_LABEL[auto] })
      } catch (e) {
        room = t('Atención: no se pudo crear la sala de {provider} ({error})', {
          provider: PROVIDER_LABEL[auto],
          error: integrationErrorMessage(e, t),
        })
      }
    }

    if (d.schedule) {
      const r = await createSeries(ctx, {
        studentId: created.id,
        freq: d.schedule.freq,
        intervalWeeks: d.schedule.intervalWeeks,
        weekdays: d.schedule.weekdays,
        time: d.schedule.time,
        startsOn: d.schedule.startsOn,
        until: null,
        durationMin: d.defaultDurationMin,
        priceCents: d.billingMode === 'per_lesson' || d.billingMode === 'monthly_settlement' ? d.defaultPriceCents : 0,
        lessonType: d.schedule.lessonType,
      })
      if (!r.ok) {
        const { t } = await getI18n()
        return { ok: false, error: t('Alumno creado, pero no se pudo crear el horario: {error}', { error: t(r.error) }) }
      }
      return { ok: true, id: created.id, created: r.created, overlaps: r.overlaps, room }
    }
    return { ok: true, id: created.id, room }
  })
}

export async function setStudentStatusAction(input: { id: string; status: 'active' | 'paused' | 'archived' }) {
  const schema = z.object({ id: uuid, status: z.enum(['active', 'paused', 'archived']) })
  return runAction(schema, input, async (ctx, d) => {
    const { error } = await ctx.supabase
      .from('students')
      .update({ status: d.status, archived_at: d.status === 'archived' ? new Date().toISOString() : null })
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
    if (error) return fail(error)

    // Al archivar se detienen sus series y se eliminan las clases futuras sin historial.
    if (d.status === 'archived') {
      const { data: rules, error: e2 } = await ctx.supabase
        .from('recurrence_rules')
        .select('id')
        .eq('student_id', d.id)
        .eq('active', true)
      if (e2) {
        const { t } = await getI18n()
        return {
          ok: false,
          error: t('El alumno se ha archivado, pero no se pudieron revisar sus horarios fijos: {error}', { error: t(dbErrorMessage(e2)) }),
        }
      }
      for (const r of rules ?? []) {
        const { error: e3 } = await ctx.supabase.rpc('end_series', { p_rule_id: r.id, p_from: todayIso(ctx.timezone) })
        if (e3) {
          const { t } = await getI18n()
          return {
            ok: false,
            error: t('El alumno se ha archivado, pero no se pudo terminar un horario fijo: {error}', { error: t(dbErrorMessage(e3)) }),
          }
        }
      }
    }
    return { ok: true }
  })
}

/**
 * Derecho de supresión: borra nombre, contacto, notas y mensajes de un alumno
 * ARCHIVADO. Se conservan importes y fechas de clases, cargos y pagos.
 * No se puede deshacer.
 */
export async function eraseStudentDataAction(input: { id: string; confirm: string }) {
  const schema = z.object({ id: uuid, confirm: z.literal('BORRAR', { errorMap: () => ({ message: 'Escribe BORRAR para confirmar.' }) }) })
  return runAction(schema, input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('erase_student_personal_data', { p_student_id: d.id })
    if (error) return fail(error)
    // Sus clases copiadas en Google Calendar llevan su nombre: se quitan.
    const ws = ctx.workspaceId
    after(() => forgetStudentCalendarEvents(ws, d.id).catch(() => {}))
    return { ok: true }
  })
}

const PER_CLASS = ['per_lesson', 'monthly_settlement'] as const

const billingSchema = z.object({
  id: uuid,
  billingMode: z.enum(['per_lesson', 'monthly_settlement', 'monthly_fixed', 'package']),
  preferredPaymentMethod: z.enum(['bizum', 'cash', 'transfer', 'card', 'other']).nullable(),
  defaultPriceCents: cents,
  monthlyFeeCents: cents.optional().nullable(),
})

/**
 * Cobros → «Cómo paga cada alumno»: cambia modalidad, método habitual y tarifa
 * sin abrir la ficha. Si la tarifa cambia (o pasa a pagar por clase), se aplica
 * también a sus próximas clases sin finalizar y a sus horarios.
 */
export async function setStudentBillingAction(input: z.input<typeof billingSchema>) {
  return runAction(billingSchema, input, async (ctx, d) => {
    if (d.billingMode === 'monthly_fixed' && !d.monthlyFeeCents) {
      return { ok: false as const, error: 'Indica el importe de la mensualidad.' }
    }
    const { data: before, error: readError } = await ctx.supabase
      .from('students')
      .select('default_price_cents, billing_mode')
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
      .maybeSingle()
    if (readError) return fail(readError)
    if (!before) return { ok: false as const, error: 'No se encuentra el alumno.' }

    const { error } = await ctx.supabase
      .from('students')
      .update({
        billing_mode: d.billingMode,
        monthly_fee_cents: d.billingMode === 'monthly_fixed' ? (d.monthlyFeeCents ?? null) : null,
        preferred_payment_method: d.preferredPaymentMethod,
        default_price_cents: d.defaultPriceCents,
      })
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
    if (error) return fail(error)

    const perClass = (PER_CLASS as readonly string[]).includes(d.billingMode)
    const becamePerClass = perClass && !(PER_CLASS as readonly string[]).includes(before.billing_mode)
    let lessons = 0
    if (perClass && (before.default_price_cents !== d.defaultPriceCents || becamePerClass)) {
      const rules = await ctx.supabase
        .from('recurrence_rules')
        .update({ price_cents: d.defaultPriceCents })
        .eq('student_id', d.id)
        .eq('workspace_id', ctx.workspaceId)
        .eq('active', true)
      if (rules.error) return fail(rules.error)
      const upd = await ctx.supabase
        .from('lessons')
        .update({ price_cents: d.defaultPriceCents })
        .eq('student_id', d.id)
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'scheduled')
        .gte('starts_at', new Date().toISOString())
        .select('id')
      if (upd.error) return fail(upd.error)
      lessons = upd.data?.length ?? 0
    }
    return { ok: true as const, lessons }
  })
}
