'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { dayRangeUtc, addDays, todayIso } from '@/lib/admin/dates'
import { normalizePhone } from '@/lib/admin/whatsapp'
import { cents, duration, fail, isoDate, managerOnly, optionalText, optionalUrl, runAction, uuid } from './shared'

export async function saveSettingsAction(input: {
  teacherName: string
  businessName: string
  defaultPriceCents: number
  defaultDurationMin: number
  defaultCountryCode: string
  defaultMeetingUrl?: string | null
  lowPackageThreshold: number
}) {
  const schema = z.object({
    teacherName: z.string().trim().max(120),
    businessName: z.string().trim().max(120),
    defaultPriceCents: cents,
    defaultDurationMin: duration,
    defaultCountryCode: z.string().regex(/^\d{1,4}$/, 'Prefijo no válido'),
    defaultMeetingUrl: optionalUrl,
    lowPackageThreshold: z.number().int().min(0).max(50),
  })
  return runAction(schema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase
      .from('settings')
      .update({
        teacher_name: d.teacherName,
        business_name: d.businessName,
        default_price_cents: d.defaultPriceCents,
        default_duration_min: d.defaultDurationMin,
        default_country_code: d.defaultCountryCode,
        default_meeting_url: d.defaultMeetingUrl,
        low_package_threshold: d.lowPackageThreshold,
      })
      .eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}

export async function saveTemplateAction(input: { key: string; name: string; body: string }) {
  const schema = z.object({
    key: z.string().regex(/^[a-z_]{2,40}$/),
    name: z.string().trim().min(1).max(80),
    body: z.string().trim().min(1, 'El mensaje no puede estar vacío').max(2000),
  })
  return runAction(schema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase
      .from('message_templates')
      .upsert({ workspace_id: ctx.workspaceId, key: d.key, name: d.name, body: d.body }, { onConflict: 'workspace_id,key' })
    return error ? fail(error) : { ok: true }
  })
}

export async function savePackageAction(input: {
  id?: string | null
  name: string
  sessions: number
  priceCents: number
  validDays?: number | null
  active: boolean
}) {
  const schema = z.object({
    id: uuid.optional().nullable(),
    name: z.string().trim().min(1, 'Pon un nombre').max(80),
    sessions: z.number().int().min(1).max(200),
    priceCents: cents,
    validDays: z.number().int().min(1).max(1000).optional().nullable(),
    active: z.boolean(),
  })
  return runAction(schema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const row = {
      name: d.name,
      sessions: d.sessions,
      price_cents: d.priceCents,
      valid_days: d.validDays ?? null,
      active: d.active,
    }
    const { error } = d.id
      ? await ctx.supabase.from('packages').update(row).eq('id', d.id).eq('workspace_id', ctx.workspaceId)
      : await ctx.supabase.from('packages').insert({ ...row, workspace_id: ctx.workspaceId })
    return error ? fail(error) : { ok: true }
  })
}

export async function addTimeOffAction(input: { startsOn: string; endsOn: string; reason?: string | null; cancelLessons: boolean }) {
  const schema = z
    .object({
      startsOn: isoDate,
      endsOn: isoDate,
      reason: optionalText(120),
      cancelLessons: z.boolean(),
    })
    .refine((d) => d.endsOn >= d.startsOn, 'La fecha final debe ser igual o posterior a la inicial')
  return runAction(schema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase.from('time_off').insert({
      workspace_id: ctx.workspaceId,
      starts_on: d.startsOn,
      ends_on: d.endsOn,
      reason: d.reason ?? 'Vacaciones',
    })
    if (error) return fail(error)

    let cancelled = 0
    if (d.cancelLessons) {
      const from = dayRangeUtc(d.startsOn, ctx.timezone).from
      const to = dayRangeUtc(addDays(d.endsOn, 0), ctx.timezone).to
      const { data, error: e2 } = await ctx.supabase
        .from('lessons')
        .update({
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          cancel_reason: d.reason ?? 'Vacaciones',
        })
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'scheduled')
        .gte('starts_at', from)
        .lt('starts_at', to)
        .select('id')
      if (e2) return fail(e2)
      cancelled = data?.length ?? 0
    }
    return { ok: true, cancelled }
  })
}

export async function deleteTimeOffAction(input: { id: string }) {
  return runAction(z.object({ id: uuid }), input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase.from('time_off').delete().eq('id', d.id).eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}

export async function logMessageAction(input: {
  studentId?: string | null
  lessonId?: string | null
  templateKey?: string | null
  body: string
  /** Por dónde se abrió: WhatsApp (por defecto) o email. */
  channel?: 'whatsapp_link' | 'email_link'
}) {
  const schema = z.object({
    channel: z.enum(['whatsapp_link', 'email_link']).optional(),
    studentId: uuid.optional().nullable(),
    lessonId: uuid.optional().nullable(),
    templateKey: z.string().max(40).optional().nullable(),
    body: z.string().min(1).max(4000),
  })
  return runAction(schema, input, async (ctx, d) => {
    const { data, error } = await ctx.supabase
      .from('message_logs')
      .insert({
        workspace_id: ctx.workspaceId,
        student_id: d.studentId ?? null,
        lesson_id: d.lessonId ?? null,
        template_key: d.templateKey ?? null,
        body: d.body,
        channel: d.channel ?? 'whatsapp_link',
        status: 'opened',
      })
      .select('id')
      .single()
    return error || !data ? fail(error) : { ok: true, id: data.id }
  })
}

export async function markMessageSentAction(input: { id: string }) {
  return runAction(z.object({ id: uuid }), input, async (ctx, d) => {
    const { error } = await ctx.supabase
      .from('message_logs')
      .update({ status: 'sent' })
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}

export async function signOutAction() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/admin/login')
}

/** Quién recoge el efectivo (p. ej. otra persona del centro). Vacío = nadie. */
export async function saveCashCollectorAction(input: { name: string; phone: string }) {
  const schema = z.object({ name: z.string().trim().max(80), phone: z.string().trim().max(30) })
  return runAction(schema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const phone = d.phone ? normalizePhone(d.phone, ctx.settings.default_country_code) : null
    if (d.phone && !phone) return { ok: false as const, error: 'El teléfono no es válido.' }
    if (phone && !d.name) return { ok: false as const, error: 'Indica también su nombre.' }
    const { error } = await ctx.supabase
      .from('settings')
      .update({ cash_collector_name: d.name || null, cash_collector_phone: phone })
      .eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}

/** «Ya lo he enviado» del resumen mensual de efectivo: quita el aviso del calendario. */
export async function markCashSummarySentAction() {
  return runAction(z.object({}), {}, async (ctx) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase
      .from('settings')
      .update({ cash_summary_sent_on: todayIso(ctx.timezone) })
      .eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}
