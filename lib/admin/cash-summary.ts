/**
 * Efectivo que recoge otra persona: el resumen mensual que se le manda por
 * WhatsApp con lo que tiene que recibir de cada alumno. Funciones puras.
 */
import { addDays, addMonths, formatMonthYear, startOfMonth } from './dates'
import { debtDetail, type OpenCharge } from './dunning'
import { formatCents } from './money'

/** Días antes de fin de mes en que empieza el aviso (y sigue hasta el día 5). */
const LEAD_DAYS = 2
const GRACE_DAY = 5

/** Mes del resumen: el actual, salvo los primeros días, que aún es el anterior. */
export function summaryMonth(today: string): string {
  return Number(today.slice(8, 10)) <= GRACE_DAY ? addMonths(startOfMonth(today), -1) : startOfMonth(today)
}

/** Primer día en que toca mandar el resumen del mes (los últimos días del mes). */
export function summaryWindowStart(month: string): string {
  return addDays(addMonths(month, 1), -1 - LEAD_DAYS)
}

/** ¿Hay que avisar en el calendario? Final de mes (o primeros días) y aún sin enviar. */
export function cashSummaryDue(today: string, sentOn: string | null | undefined): boolean {
  const start = summaryWindowStart(summaryMonth(today))
  if (today < start) return false
  return !sentOn || sentOn < start
}

export type CashStudent = { name: string; charges: OpenCharge[] }

export function cashTotal(students: CashStudent[]): number {
  return students.reduce((a, s) => a + s.charges.reduce((b, c) => b + Math.max(0, c.open_cents), 0), 0)
}

/** El mensaje: cada alumno con lo que debe y el detalle, y el total. */
export function buildCashSummary(p: { collectorName: string; month: string; students: CashStudent[] }): string {
  const owing = p.students
    .map((s) => ({ ...s, total: s.charges.reduce((a, c) => a + Math.max(0, c.open_cents), 0) }))
    .filter((s) => s.total > 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const head = `Hola ${p.collectorName}! Resumen del efectivo de ${formatMonthYear(p.month)}:`
  if (owing.length === 0) return `${head}\nEste mes no hay nada pendiente en efectivo. ¡Gracias!`
  const blocks = owing.map((s) => `${s.name}: ${formatCents(s.total)}\n${debtDetail(s.charges)}`)
  return [head, ...blocks, `Total a recibir: ${formatCents(cashTotal(owing))}\n¡Gracias!`].join('\n\n')
}
