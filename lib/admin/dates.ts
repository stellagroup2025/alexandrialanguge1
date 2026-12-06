/**
 * Utilidades de fecha con zona horaria explícita, sin dependencias.
 * Las fechas "de calendario" se manejan como cadenas ISO `YYYY-MM-DD` y las
 * horas como `HH:MM`; los instantes, como `Date`/ISO UTC. Así se evitan los
 * errores clásicos al cruzar los cambios de horario de verano/invierno.
 */

export const DEFAULT_TZ = 'Europe/Madrid'
export const LOCALE = 'es-ES'

/** Idioma del panel para los nombres de días y meses ('es' por defecto). */
export type DateLang = 'es' | 'en'
const loc = (lang?: DateLang) => (lang === 'en' ? 'en-GB' : LOCALE)

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && HH_MM.test(value)
}

const dtfCache = new Map<string, Intl.DateTimeFormat>()
function partsFormatter(tz: string) {
  let f = dtfCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    })
    dtfCache.set(tz, f)
  }
  return f
}

const WEEKDAY_ISO: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }

/** Partes de calendario de un instante en una zona horaria. */
export function zonedParts(instant: Date | string, tz: string = DEFAULT_TZ) {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  const parts: Record<string, string> = {}
  for (const p of partsFormatter(tz).formatToParts(date)) parts[p.type] = p.value
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    weekday: WEEKDAY_ISO[parts.weekday] ?? 1,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

function offsetMinutes(utcMs: number, tz: string) {
  const p = zonedParts(new Date(utcMs), tz)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000)
}

/** Convierte fecha + hora locales de `tz` al instante UTC correspondiente. */
export function zonedToUtc(date: string, time: string, tz: string = DEFAULT_TZ): Date {
  if (!isIsoDate(date) || !isTime(time)) throw new Error('Fecha u hora no válida')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const naive = Date.UTC(y, m - 1, d, hh, mm)
  const off1 = offsetMinutes(naive, tz)
  let utc = naive - off1 * 60000
  const off2 = offsetMinutes(utc, tz)
  if (off2 !== off1) utc = naive - off2 * 60000
  return new Date(utc)
}

export function todayIso(tz: string = DEFAULT_TZ, now: Date = new Date()) {
  return zonedParts(now, tz).date
}

export function addDays(iso: string, days: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

export function addMonths(iso: string, months: number) {
  const [y, m] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1 + months, 1))
  return dt.toISOString().slice(0, 10)
}

export function isoWeekday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return wd === 0 ? 7 : wd
}

export function startOfWeek(iso: string) {
  return addDays(iso, 1 - isoWeekday(iso))
}

export function startOfMonth(iso: string) {
  return `${iso.slice(0, 7)}-01`
}

export function daysBetween(fromIso: string, toIso: string) {
  const a = Date.parse(`${fromIso}T00:00:00Z`)
  const b = Date.parse(`${toIso}T00:00:00Z`)
  return Math.round((b - a) / 86400000)
}

/** Rango UTC [from, to) que cubre los días locales [fromIso, toIsoExclusive). */
export function localRangeUtc(fromIso: string, toIsoExclusive: string, tz: string = DEFAULT_TZ) {
  return {
    from: zonedToUtc(fromIso, '00:00', tz).toISOString(),
    to: zonedToUtc(toIsoExclusive, '00:00', tz).toISOString(),
  }
}

export function dayRangeUtc(iso: string, tz: string = DEFAULT_TZ) {
  return localRangeUtc(iso, addDays(iso, 1), tz)
}

// ---------------------------------------------------------------------------
// Formato para la interfaz
// ---------------------------------------------------------------------------
function calendarDate(iso: string) {
  // Mediodía UTC: el día de calendario no cambia al formatear en UTC.
  return new Date(`${iso}T12:00:00Z`)
}

export function formatDayLong(iso: string, lang?: DateLang) {
  return new Intl.DateTimeFormat(loc(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    calendarDate(iso),
  )
}

export function formatDayShort(iso: string, lang?: DateLang) {
  return new Intl.DateTimeFormat(loc(lang), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    calendarDate(iso),
  )
}

/** «lun», «Mon»: el día de la semana en corto, para las cabeceras del calendario. */
export function formatWeekdayShort(iso: string, lang?: DateLang) {
  return new Intl.DateTimeFormat(loc(lang), { weekday: 'short', timeZone: 'UTC' }).format(calendarDate(iso)).replace(/\./g, '')
}

export function formatDateNumeric(iso: string, lang?: DateLang) {
  return new Intl.DateTimeFormat(loc(lang), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
    calendarDate(iso),
  )
}

export function formatMonthYear(iso: string, lang?: DateLang) {
  return new Intl.DateTimeFormat(loc(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(calendarDate(iso))
}

/** Número de semana ISO (la del jueves de esa semana). */
export function isoWeekNumber(iso: string) {
  const thursday = addDays(iso, 4 - isoWeekday(iso))
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1
}

/** Título de una semana: «diciembre de 2026» o, si cae entre dos meses, «nov – dic 2026». */
export function formatWeekTitle(weekStartIso: string, lang?: DateLang) {
  const end = addDays(weekStartIso, 6)
  if (weekStartIso.slice(0, 7) === end.slice(0, 7)) return formatMonthYear(weekStartIso, lang)
  const short = (iso: string, year: boolean) =>
    new Intl.DateTimeFormat(loc(lang), { month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
      .format(calendarDate(iso))
      .replace(/\./g, '')
  const sameYear = weekStartIso.slice(0, 4) === end.slice(0, 4)
  return `${short(weekStartIso, !sameYear)} – ${short(end, true)}`
}

export function formatTime(instant: Date | string, tz: string = DEFAULT_TZ) {
  return zonedParts(instant, tz).time
}

export function formatDateTime(instant: Date | string, tz: string = DEFAULT_TZ, lang?: DateLang) {
  const p = zonedParts(instant, tz)
  return `${formatDayShort(p.date, lang)} · ${p.time}`
}

export const WEEKDAYS = [
  { value: 1, short: 'L', label: 'Lunes' },
  { value: 2, short: 'M', label: 'Martes' },
  { value: 3, short: 'X', label: 'Miércoles' },
  { value: 4, short: 'J', label: 'Jueves' },
  { value: 5, short: 'V', label: 'Viernes' },
  { value: 6, short: 'S', label: 'Sábado' },
  { value: 7, short: 'D', label: 'Domingo' },
] as const

const WEEKDAYS_EN = [
  { value: 1, short: 'M', label: 'Monday' },
  { value: 2, short: 'T', label: 'Tuesday' },
  { value: 3, short: 'W', label: 'Wednesday' },
  { value: 4, short: 'T', label: 'Thursday' },
  { value: 5, short: 'F', label: 'Friday' },
  { value: 6, short: 'S', label: 'Saturday' },
  { value: 7, short: 'S', label: 'Sunday' },
] as const

/** Días de la semana en el idioma del panel. */
export function weekdays(lang?: DateLang) {
  return lang === 'en' ? WEEKDAYS_EN : WEEKDAYS
}
