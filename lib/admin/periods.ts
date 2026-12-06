import { addDays, addMonths, isIsoDate, startOfMonth, startOfWeek } from './dates'

/** Periodo de informes → rango de días locales [from, to). */
export function resolvePeriod(p: string | undefined, fromQ: string | undefined, toQ: string | undefined, today: string) {
  switch (p) {
    case 'hoy':
      return { key: 'hoy', from: today, to: addDays(today, 1) }
    case 'semana':
      return { key: 'semana', from: startOfWeek(today), to: addDays(startOfWeek(today), 7) }
    case 'mes-anterior':
      return { key: 'mes-anterior', from: addMonths(startOfMonth(today), -1), to: startOfMonth(today) }
    case 'rango':
      if (isIsoDate(fromQ) && isIsoDate(toQ) && toQ >= fromQ) return { key: 'rango', from: fromQ, to: addDays(toQ, 1) }
      return { key: 'mes', from: startOfMonth(today), to: addMonths(startOfMonth(today), 1) }
    default:
      return { key: 'mes', from: startOfMonth(today), to: addMonths(startOfMonth(today), 1) }
  }
}
