import type { BillingMode, FinishOption, LessonStatus, PaymentMethod } from './labels'

export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info'

export type PaymentState = { label: string; tone: Tone }

/** Estado de cobro de una clase a partir de su facturación y del cargo asociado. */
export function lessonPaymentState(input: {
  status: LessonStatus
  billing: string | null
  billingMode: BillingMode
  charge?: { amount_cents: number; open_cents: number } | null
}): PaymentState {
  const { status, billing, billingMode, charge } = input
  if (status === 'cancelled') return { label: 'Sin cobro', tone: 'neutral' }
  if (status !== 'completed') {
    if (billingMode === 'monthly_fixed') return { label: 'Mensualidad', tone: 'neutral' }
    if (billingMode === 'package') return { label: 'Bono', tone: 'neutral' }
    return { label: 'Por cobrar', tone: 'neutral' }
  }
  if (billing === 'monthly') return { label: 'Mensualidad', tone: 'success' }
  if (billing === 'package') return { label: 'Bono', tone: 'success' }
  if (billing === 'free' || !charge) return { label: 'Sin coste', tone: 'neutral' }
  if (charge.open_cents <= 0) return { label: 'Cobrada', tone: 'success' }
  if (charge.open_cents < charge.amount_cents) return { label: 'Pago parcial', tone: 'warning' }
  return { label: 'Pendiente', tone: 'warning' }
}

export function lessonStatusState(status: LessonStatus, startsAt: string, now = new Date()): PaymentState {
  switch (status) {
    case 'completed':
      return { label: 'Realizada', tone: 'success' }
    case 'cancelled':
      return { label: 'Cancelada', tone: 'neutral' }
    case 'no_show':
      return { label: 'No asistió', tone: 'danger' }
    default:
      return new Date(startsAt) < now ? { label: 'Sin finalizar', tone: 'warning' } : { label: 'Programada', tone: 'info' }
  }
}

/** Opción de cobro precargada al finalizar una clase. */
export function defaultFinishOption(input: {
  billingMode: BillingMode
  preferredMethod: PaymentMethod | null
  priceCents: number
  creditCents: number
  packageSessionsRemaining: number
}): FinishOption {
  const { billingMode, preferredMethod, priceCents, creditCents, packageSessionsRemaining } = input
  if (billingMode === 'monthly_fixed') return 'monthly'
  if (billingMode === 'package' && packageSessionsRemaining > 0) return 'package'
  if (billingMode === 'monthly_settlement') return 'pending'
  if (priceCents === 0) return 'free'
  if (creditCents >= priceCents) return 'prepaid'
  if (preferredMethod === 'cash' || preferredMethod === 'transfer' || preferredMethod === 'bizum') return preferredMethod
  return 'bizum'
}
