import { describe, expect, it } from 'vitest'
import { defaultFinishOption, lessonPaymentState, lessonStatusState } from '@/lib/admin/lesson-logic'

const base = { billingMode: 'per_lesson' as const, preferredMethod: null, priceCents: 2000, creditCents: 0, packageSessionsRemaining: 0 }

describe('opción de cobro precargada al finalizar', () => {
  it('mensualidad fija → incluida en mensualidad', () => {
    expect(defaultFinishOption({ ...base, billingMode: 'monthly_fixed' })).toBe('monthly')
  })
  it('bono con sesiones → bono; sin sesiones → no ofrece bono', () => {
    expect(defaultFinishOption({ ...base, billingMode: 'package', packageSessionsRemaining: 3 })).toBe('package')
    expect(defaultFinishOption({ ...base, billingMode: 'package', packageSessionsRemaining: 0 })).not.toBe('package')
  })
  it('liquidación mensual → pendiente', () => {
    expect(defaultFinishOption({ ...base, billingMode: 'monthly_settlement' })).toBe('pending')
  })
  it('con crédito suficiente → ya pagado (no se duplica el cobro)', () => {
    expect(defaultFinishOption({ ...base, creditCents: 2000 })).toBe('prepaid')
    expect(defaultFinishOption({ ...base, creditCents: 1999 })).toBe('bizum')
  })
  it('respeta el método preferido', () => {
    expect(defaultFinishOption({ ...base, preferredMethod: 'cash' })).toBe('cash')
  })
  it('precio 0 → sin coste', () => {
    expect(defaultFinishOption({ ...base, priceCents: 0 })).toBe('free')
  })
})

describe('estado de cobro de una clase', () => {
  it('realizada y pagada', () => {
    expect(lessonPaymentState({ status: 'completed', billing: 'charge', billingMode: 'per_lesson', charge: { amount_cents: 2000, open_cents: 0 } }).tone).toBe('success')
  })
  it('pago parcial y pendiente', () => {
    expect(lessonPaymentState({ status: 'completed', billing: 'charge', billingMode: 'per_lesson', charge: { amount_cents: 2000, open_cents: 500 } }).label).toBe('Pago parcial')
    expect(lessonPaymentState({ status: 'completed', billing: 'charge', billingMode: 'per_lesson', charge: { amount_cents: 2000, open_cents: 2000 } }).label).toBe('Pendiente')
  })
  it('mensualidad y bono', () => {
    expect(lessonPaymentState({ status: 'completed', billing: 'monthly', billingMode: 'monthly_fixed' }).label).toBe('Mensualidad')
    expect(lessonPaymentState({ status: 'completed', billing: 'package', billingMode: 'package' }).label).toBe('Bono')
  })
  it('programada en el pasado → sin finalizar', () => {
    expect(lessonStatusState('scheduled', '2020-01-01T10:00:00Z').label).toBe('Sin finalizar')
    expect(lessonStatusState('scheduled', '2999-01-01T10:00:00Z').label).toBe('Programada')
  })
})
