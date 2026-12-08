// Días sin cole de los alumnos (Madrid capital): avisa en el calendario de que ese día
// es fácil que cancelen. Sólo informa: no cambia ni cancela ninguna clase.
//
// Fuente: Orden 2034/2026 de la Comunidad de Madrid, calendario escolar 2026/2027
// (BOCM núm. 131, de 4 de junio de 2026), para Infantil 2º ciclo, Primaria, ESO y
// Bachillerato, más las fiestas locales de Madrid capital.
// Cada junio se publica el del curso siguiente: añadirlo aquí antes de septiembre.

export type SchoolDayOff = { label: string }

type Span = { from: string; to: string; label: string }

const MADRID: Span[] = [
  { from: '2026-10-12', to: '2026-10-12', label: 'Fiesta Nacional' },
  { from: '2026-11-02', to: '2026-11-02', label: 'Todos los Santos' },
  { from: '2026-11-09', to: '2026-11-09', label: 'La Almudena' },
  { from: '2026-12-07', to: '2026-12-08', label: 'Puente de diciembre' },
  { from: '2026-12-23', to: '2027-01-06', label: 'Navidad' },
  { from: '2027-01-07', to: '2027-01-08', label: 'Día no lectivo' },
  { from: '2027-02-12', to: '2027-02-15', label: 'Semana blanca' },
  { from: '2027-03-19', to: '2027-03-19', label: 'San José' },
  { from: '2027-03-20', to: '2027-03-28', label: 'Semana Santa' },
  { from: '2027-03-29', to: '2027-03-29', label: 'Día no lectivo' },
  { from: '2027-05-15', to: '2027-05-15', label: 'San Isidro' },
  { from: '2027-06-19', to: '2027-08-31', label: 'Verano' },
]

/** Último día que cubren los datos (el curso siguiente aún no está publicado). */
export const SCHOOL_CALENDAR_UNTIL = '2027-08-31'

/** ¿Ese día (YYYY-MM-DD, hora de Madrid) no hay cole? */
export function schoolDayOff(date: string): SchoolDayOff | null {
  const s = MADRID.find((x) => date >= x.from && date <= x.to)
  return s ? { label: s.label } : null
}
