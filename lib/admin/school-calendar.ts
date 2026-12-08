// Días sin cole de los alumnos: avisa en el calendario de que ese día es fácil que
// cancelen. Sólo informa: no cambia ni cancela ninguna clase.
//
// Fuente: Orden 2034/2026 de la Comunidad de Madrid, calendario escolar 2026/2027
// (BOCM núm. 131, de 4 de junio de 2026), para Infantil 2º ciclo, Primaria, ESO y
// Bachillerato. Además, cada municipio tiene dos fiestas locales sin cole: van en
// LOCAL según el municipio del colegio del alumno (`students.school_town`).
// Cada junio se publica el del curso siguiente: añadirlo aquí antes de septiembre.

export type SchoolDayOff = { label: string; town?: string }

type Span = { from: string; to: string; label: string }

/** Toda la Comunidad de Madrid. */
const REGION: Span[] = [
  { from: '2026-10-12', to: '2026-10-12', label: 'Fiesta Nacional' },
  { from: '2026-11-02', to: '2026-11-02', label: 'Todos los Santos' },
  { from: '2026-12-07', to: '2026-12-08', label: 'Puente de diciembre' },
  { from: '2026-12-23', to: '2027-01-06', label: 'Navidad' },
  { from: '2027-01-07', to: '2027-01-08', label: 'Día no lectivo' },
  { from: '2027-02-12', to: '2027-02-15', label: 'Semana blanca' },
  { from: '2027-03-19', to: '2027-03-19', label: 'San José' },
  { from: '2027-03-20', to: '2027-03-28', label: 'Semana Santa' },
  { from: '2027-03-29', to: '2027-03-29', label: 'Día no lectivo' },
  { from: '2027-06-19', to: '2027-08-31', label: 'Verano' },
]

/** Fiestas locales, por municipio (clave en minúsculas y sin tildes). */
const LOCAL: Record<string, Span[]> = {
  madrid: [
    { from: '2026-11-09', to: '2026-11-09', label: 'La Almudena' },
    { from: '2027-05-15', to: '2027-05-15', label: 'San Isidro' },
  ],
}

/** Municipio por defecto (todos los alumnos actuales). */
export const DEFAULT_SCHOOL_TOWN = 'Madrid'

/** Último día que cubren los datos (el curso siguiente aún no está publicado). */
export const SCHOOL_CALENDAR_UNTIL = '2027-08-31'

export function townKey(town: string | null | undefined): string {
  return (town ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** ¿Tenemos las fiestas locales de ese municipio? */
export function hasLocalHolidays(town: string | null | undefined): boolean {
  return townKey(town) in LOCAL
}

const find = (spans: Span[] | undefined, date: string) => spans?.find((x) => date >= x.from && date <= x.to)

/**
 * ¿Ese día (YYYY-MM-DD, hora de Madrid) no hay cole? Sin municipio, sólo cuenta lo
 * de toda la Comunidad; con municipio, también sus fiestas locales.
 */
export function schoolDayOff(date: string, town?: string | null): SchoolDayOff | null {
  const r = find(REGION, date)
  if (r) return { label: r.label }
  const l = town ? find(LOCAL[townKey(town)], date) : undefined
  return l ? { label: l.label, town: town!.trim() } : null
}

/**
 * Para la cabecera del calendario: lo de toda la Comunidad o, si no, la fiesta local
 * de alguno de los municipios de los alumnos (la primera que haya).
 */
export function schoolDayOffAny(date: string, towns: Iterable<string | null | undefined>): SchoolDayOff | null {
  const r = schoolDayOff(date)
  if (r) return r
  for (const t of towns) {
    const l = schoolDayOff(date, t)
    if (l) return l
  }
  return null
}
