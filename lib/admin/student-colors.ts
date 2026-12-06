/**
 * Colores de alumno para el calendario (como los calendarios de colores de
 * Google Calendar). Evitan el verde, el ámbar y el rojo puros, que en el panel
 * significan estado (hecho, pendiente, error).
 */
export const STUDENT_COLORS = ['blue', 'sky', 'cyan', 'teal', 'lime', 'yellow', 'orange', 'pink', 'fuchsia', 'violet', 'indigo', 'stone'] as const
export type StudentColor = (typeof STUDENT_COLORS)[number]

export const STUDENT_COLOR_LABEL: Record<StudentColor, string> = {
  blue: 'Azul',
  sky: 'Celeste',
  cyan: 'Turquesa',
  teal: 'Verde azulado',
  lime: 'Lima',
  yellow: 'Amarillo',
  orange: 'Naranja',
  pink: 'Rosa',
  fuchsia: 'Fucsia',
  violet: 'Violeta',
  indigo: 'Añil',
  stone: 'Piedra',
}

export function isStudentColor(v: unknown): v is StudentColor {
  return typeof v === 'string' && (STUDENT_COLORS as readonly string[]).includes(v)
}

/** Color automático: sale del id, así que es siempre el mismo para cada alumno. */
export function autoStudentColor(id: string): StudentColor {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return STUDENT_COLORS[h % STUDENT_COLORS.length]
}

/** El color elegido para el alumno o, si no tiene, el automático. */
export function studentColor(student: { id: string; color?: string | null }): StudentColor {
  return isStudentColor(student.color) ? student.color : autoStudentColor(student.id)
}
