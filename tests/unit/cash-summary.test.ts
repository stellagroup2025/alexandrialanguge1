import { describe, expect, it } from 'vitest'
import { buildCashSummary, cashSummaryDue, summaryMonth } from '@/lib/admin/cash-summary'

describe('resumen mensual de efectivo', () => {
  it('el mes del resumen es el anterior durante los primeros días', () => {
    expect(summaryMonth('2026-12-29')).toBe('2026-12-01')
    expect(summaryMonth('2027-01-03')).toBe('2026-12-01')
    expect(summaryMonth('2027-01-10')).toBe('2027-01-01')
  })

  it('avisa los últimos días del mes y hasta el día 5, si no se ha enviado', () => {
    expect(cashSummaryDue('2026-12-28', null)).toBe(false)
    expect(cashSummaryDue('2026-12-29', null)).toBe(true)
    expect(cashSummaryDue('2027-01-05', null)).toBe(true)
    expect(cashSummaryDue('2027-01-06', null)).toBe(false)
    expect(cashSummaryDue('2026-12-30', '2026-12-29')).toBe(false)
    expect(cashSummaryDue('2026-12-30', '2026-11-30')).toBe(true)
    expect(cashSummaryDue('2027-02-26', null)).toBe(true)
  })

  it('lista cada alumno con su detalle y el total', () => {
    const text = buildCashSummary({
      collectorName: 'Rosa',
      month: '2026-12-01',
      students: [
        { name: 'Luis Prueba', charges: [{ description: 'Mensualidad diciembre 2026', due_date: '2026-12-01', open_cents: 12000 }] },
        {
          name: 'Ana Ejemplo',
          charges: [
            { description: 'Clase 10/12/2026 18:00', due_date: '2026-12-10', open_cents: 2000 },
            { description: 'Clase 03/12/2026 18:00', due_date: '2026-12-03', open_cents: 2000 },
          ],
        },
        { name: 'Marta Demo', charges: [] },
      ],
    })
    expect(text).toBe(
      'Hola Rosa! Resumen del efectivo de diciembre de 2026:\n\n' +
        'Ana Ejemplo: 40,00 €\n· Clase 03/12/2026 18:00: 20,00 €\n· Clase 10/12/2026 18:00: 20,00 €\n\n' +
        'Luis Prueba: 120,00 €\n· Mensualidad diciembre 2026: 120,00 €\n\n' +
        'Total a recibir: 160,00 €\n¡Gracias!',
    )
  })

  it('si nadie debe nada lo dice', () => {
    expect(buildCashSummary({ collectorName: 'Rosa', month: '2026-12-01', students: [] })).toMatch(/no hay nada pendiente/)
  })
})
