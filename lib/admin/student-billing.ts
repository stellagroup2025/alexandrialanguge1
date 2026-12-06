/**
 * Cobros → «Por alumno»: qué pasa con los pagos de cada alumno, en una fila.
 * Funciones puras (sin base de datos) para poder probarlas.
 */

export type StudentBillingState = 'overdue' | 'owes' | 'unfinished' | 'ok' | 'idle'

export type StudentBillingInput = {
  id: string
  /** Lo que debe hoy (cargos abiertos menos pagos). */
  balanceCents: number
  overdueCents: number
  /** Pagado de más, a su favor. */
  creditCents: number
  /** Clases ya pasadas que siguen sin finalizar (no se ha apuntado ni cobro ni deuda). */
  unfinished: number
  unfinishedCents: number
  /** Del periodo elegido. */
  done: number
  upcoming: number
  paidCents: number
}

export type StudentBillingRow = StudentBillingInput & { state: StudentBillingState }

export const STATE_RANK: Record<StudentBillingState, number> = { overdue: 0, owes: 1, unfinished: 2, ok: 3, idle: 4 }

export function billingState(r: StudentBillingInput): StudentBillingState {
  if (r.overdueCents > 0) return 'overdue'
  if (r.balanceCents > 0) return 'owes'
  if (r.unfinished > 0) return 'unfinished'
  if (r.done > 0 || r.upcoming > 0 || r.paidCents > 0) return 'ok'
  return 'idle'
}

/** Primero lo que requiere acción: vencido, debe, sin finalizar; luego al día y sin clases. */
export function sortBillingRows<T extends StudentBillingInput & { name: string }>(rows: T[]): (T & { state: StudentBillingState })[] {
  return rows
    .map((r) => ({ ...r, state: billingState(r) }))
    .sort(
      (a, b) =>
        STATE_RANK[a.state] - STATE_RANK[b.state] ||
        b.balanceCents - a.balanceCents ||
        b.unfinished - a.unfinished ||
        a.name.localeCompare(b.name, 'es'),
    )
}

/** «2 dadas · 1 próxima» (o «Sin clases»). */
export function lessonsSummary(done: number, upcoming: number): string {
  const parts: string[] = []
  if (done) parts.push(`${done} ${done === 1 ? 'dada' : 'dadas'}`)
  if (upcoming) parts.push(`${upcoming} ${upcoming === 1 ? 'próxima' : 'próximas'}`)
  return parts.length ? parts.join(' · ') : 'Sin clases'
}
