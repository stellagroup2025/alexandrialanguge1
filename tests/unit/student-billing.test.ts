import { describe, expect, it } from 'vitest'
import { billingState, lessonsSummary, sortBillingRows } from '@/lib/admin/student-billing'

const base = { id: 'x', name: 'X', balanceCents: 0, overdueCents: 0, creditCents: 0, unfinished: 0, unfinishedCents: 0, done: 0, upcoming: 0, paidCents: 0 }

describe('estado de pagos por alumno', () => {
  it('prioriza vencido, deuda y clases sin finalizar', () => {
    expect(billingState({ ...base, balanceCents: 2000, overdueCents: 2000 })).toBe('overdue')
    expect(billingState({ ...base, balanceCents: 2000 })).toBe('owes')
    expect(billingState({ ...base, unfinished: 1 })).toBe('unfinished')
    expect(billingState({ ...base, done: 1 })).toBe('ok')
    expect(billingState(base)).toBe('idle')
  })

  it('ordena primero lo que pide acción', () => {
    const rows = sortBillingRows([
      { ...base, id: 'a', name: 'Ana', done: 2 },
      { ...base, id: 'b', name: 'Bea', unfinished: 1 },
      { ...base, id: 'c', name: 'Carla', balanceCents: 1000 },
      { ...base, id: 'd', name: 'Dani', balanceCents: 500, overdueCents: 500 },
      { ...base, id: 'e', name: 'Eva' },
    ])
    expect(rows.map((r) => r.id)).toEqual(['d', 'c', 'b', 'a', 'e'])
  })

  it('resume las clases del periodo', () => {
    expect(lessonsSummary(0, 0)).toBe('Sin clases')
    expect(lessonsSummary(1, 2)).toBe('1 dada · 2 próximas')
  })
})
