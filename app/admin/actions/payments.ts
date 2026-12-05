'use server'

import { z } from 'zod'
import { startOfMonth, todayIso, zonedToUtc } from '@/lib/admin/dates'
import { cents, fail, idemKey, isoDate, optionalText, reason, runAction, uuid } from './shared'

const receivedMethod = z.enum(['bizum', 'cash', 'transfer', 'card', 'other'])

/** Fecha local del pago → instante. Hoy: ahora; otro día: mediodía local. */
function receivedAt(dateIso: string, tz: string) {
  return dateIso === todayIso(tz) ? new Date().toISOString() : zonedToUtc(dateIso, '12:00', tz).toISOString()
}

export async function recordPaymentAction(input: {
  studentId: string
  amountCents: number
  method: string
  date: string
  notes?: string | null
  chargeIds?: string[]
  idempotencyKey: string
}) {
  const schema = z.object({
    studentId: uuid,
    amountCents: cents.min(1, 'El importe debe ser mayor que cero'),
    method: receivedMethod,
    date: isoDate,
    notes: optionalText(500),
    chargeIds: z.array(uuid).max(100).optional(),
    idempotencyKey: idemKey,
  })
  return runAction(schema, input, async (ctx, d) => {
    if (d.date > todayIso(ctx.timezone)) return { ok: false, error: 'La fecha del pago no puede ser futura.' }
    const { error } = await ctx.supabase.rpc('record_payment', {
      p_student_id: d.studentId,
      p_amount_cents: d.amountCents,
      p_method: d.method,
      p_received_at: receivedAt(d.date, ctx.timezone),
      p_notes: d.notes ?? undefined,
      p_charge_ids: d.chargeIds?.length ? d.chargeIds : undefined,
      p_idempotency_key: d.idempotencyKey,
    })
    return error ? fail(error) : { ok: true }
  })
}

export async function voidPaymentAction(input: { paymentId: string; reason: string }) {
  return runAction(z.object({ paymentId: uuid, reason }), input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('void_payment', { p_payment_id: d.paymentId, p_reason: d.reason })
    return error ? fail(error) : { ok: true }
  })
}

export async function voidChargeAction(input: { chargeId: string; reason: string }) {
  return runAction(z.object({ chargeId: uuid, reason }), input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('void_charge', { p_charge_id: d.chargeId, p_reason: d.reason })
    return error ? fail(error) : { ok: true }
  })
}

/** Ajuste con signo: positivo añade deuda, negativo la reduce. */
export async function adjustmentAction(input: {
  studentId: string
  amountCents: number
  reason: string
  opening: boolean
  idempotencyKey: string
}) {
  const schema = z.object({
    studentId: uuid,
    amountCents: z
      .number()
      .int()
      .refine((v) => v !== 0 && Math.abs(v) <= 10_000_000, 'Importe no válido'),
    reason,
    opening: z.boolean(),
    idempotencyKey: idemKey,
  })
  return runAction(schema, input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('add_adjustment', {
      p_student_id: d.studentId,
      p_amount_cents: d.amountCents,
      p_reason: d.reason,
      p_opening_balance: d.opening,
      p_idempotency_key: d.idempotencyKey,
    })
    return error ? fail(error) : { ok: true }
  })
}

export async function refundAction(input: {
  studentId: string
  amountCents: number
  method: string
  reason: string
  idempotencyKey: string
}) {
  const schema = z.object({
    studentId: uuid,
    amountCents: cents.min(1),
    method: receivedMethod,
    reason,
    idempotencyKey: idemKey,
  })
  return runAction(schema, input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('refund_credit', {
      p_student_id: d.studentId,
      p_amount_cents: d.amountCents,
      p_method: d.method,
      p_reason: d.reason,
      p_idempotency_key: d.idempotencyKey,
    })
    return error ? fail(error) : { ok: true }
  })
}

export async function sellPackageAction(input: {
  studentId: string
  packageId?: string | null
  name: string
  sessions: number
  priceCents: number
  expiresOn?: string | null
  paymentMethod?: string | null
  idempotencyKey: string
}) {
  const schema = z.object({
    studentId: uuid,
    packageId: uuid.optional().nullable(),
    name: z.string().trim().min(1, 'Pon un nombre al bono').max(80),
    sessions: z.number().int().min(1).max(200),
    priceCents: cents,
    expiresOn: isoDate.optional().nullable(),
    paymentMethod: receivedMethod.optional().nullable(),
    idempotencyKey: idemKey,
  })
  return runAction(schema, input, async (ctx, d) => {
    const { error } = await ctx.supabase.rpc('sell_package', {
      p_student_id: d.studentId,
      p_name: d.name,
      p_sessions: d.sessions,
      p_price_cents: d.priceCents,
      p_expires_on: d.expiresOn ?? undefined,
      p_package_id: d.packageId ?? undefined,
      p_payment_method: d.paymentMethod ?? undefined,
      p_idempotency_key: d.idempotencyKey,
    })
    return error ? fail(error) : { ok: true }
  })
}

export async function generateMonthlyAction(input: { month: string }) {
  return runAction(z.object({ month: isoDate }), input, async (ctx, d) => {
    const { data, error } = await ctx.supabase.rpc('generate_monthly_charges', {
      p_workspace_id: ctx.workspaceId,
      p_month: startOfMonth(d.month),
    })
    return error ? fail(error) : { ok: true, created: data ?? 0 }
  })
}
