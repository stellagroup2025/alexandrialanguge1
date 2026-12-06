/**
 * Colores de alumno para el calendario (como los calendarios de colores de
 * Google Calendar). Evitan el verde, el ámbar y el rojo puros, que en el panel
 * significan estado (hecho, pendiente, error).
 */
// El orden importa: es el del reparto (ver `pickStudentColor`), así que los
// primeros son los que más contrastan entre sí.
export const STUDENT_COLORS = ['blue', 'orange', 'lime', 'fuchsia', 'sky', 'yellow', 'teal', 'pink', 'violet', 'stone', 'cyan', 'indigo'] as const
export type StudentColor = (typeof STUDENT_COLORS)[number]

export const STUDENT_COLOR_LABEL: Record<StudentColor, string> = {
  blue: 'Azul',
  sky: 'Celeste',
  cyan: 'Turquesa',
  teal: 'Verde petróleo',
  lime: 'Lima',
  yellow: 'Amarillo',
  orange: 'Naranja',
  pink: 'Rosa',
  fuchsia: 'Fucsia',
  violet: 'Violeta',
  indigo: 'Azul marino',
  stone: 'Gris piedra',
}

export function isStudentColor(v: unknown): v is StudentColor {
  return typeof v === 'string' && (STUDENT_COLORS as readonly string[]).includes(v)
}

/**
 * Color de reserva para un alumno sin color guardado: sale del id, así que es
 * siempre el mismo, pero puede coincidir con el de otro. Por eso al guardar un
 * alumno se le asigna uno con `pickStudentColor`.
 */
export function autoStudentColor(id: string): StudentColor {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return STUDENT_COLORS[h % STUDENT_COLORS.length]
}

/** El color elegido para el alumno o, si no tiene, el automático. */
export function studentColor(student: { id: string; color?: string | null }): StudentColor {
  return isStudentColor(student.color) ? student.color : autoStudentColor(student.id)
}

/**
 * Reparto: el color menos usado entre los demás alumnos (a igualdad, el primero
 * de la lista). Así no se repite ninguno hasta que hay más alumnos que colores.
 */
export function pickStudentColor(others: { id: string; color?: string | null }[]): StudentColor {
  const used = new Map<StudentColor, number>()
  for (const o of others) {
    const c = studentColor(o)
    used.set(c, (used.get(c) ?? 0) + 1)
  }
  let best: StudentColor = STUDENT_COLORS[0]
  for (const c of STUDENT_COLORS) if ((used.get(c) ?? 0) < (used.get(best) ?? 0)) best = c
  return best
}
