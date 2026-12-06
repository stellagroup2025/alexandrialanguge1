/** Traduce errores de la base de datos a mensajes comprensibles. */
const MESSAGES: Record<string, string> = {
  forbidden: 'No tienes permiso para esta acción.',
  lesson_not_found: 'La clase no existe.',
  lesson_cancelled: 'La clase está cancelada.',
  lesson_not_completed: 'La clase no está marcada como realizada.',
  lesson_not_in_series: 'Esta clase no pertenece a una serie.',
  student_not_found: 'El alumno no existe.',
  student_not_archived: 'Primero archiva al alumno.',
  series_not_found: 'La serie no existe.',
  payment_not_found: 'El pago no existe.',
  charge_not_found: 'El cargo no existe.',
  invalid_option: 'Opción de cobro no válida.',
  invalid_duration: 'La duración no es válida.',
  invalid_price: 'El importe no es válido.',
  invalid_amount: 'El importe no es válido.',
  invalid_method: 'Método de pago no válido.',
  invalid_sessions: 'Número de sesiones no válido.',
  future_payment: 'La fecha del pago no puede ser futura.',
  reason_required: 'Indica el motivo (mínimo 3 caracteres).',
  insufficient_credit: 'El alumno no tiene saldo a favor suficiente.',
  no_package_available: 'El alumno no tiene un bono con sesiones disponibles.',
  allocation_exceeds_payment: 'Error de cuadre: el pago ya está asignado.',
  allocation_exceeds_charge: 'Error de cuadre: el cargo ya está cubierto.',
  invalid_teacher: 'Elige un profesor o la gerente del equipo (con acceso al panel).',
  invalid_role: 'Rol no válido: elige gerente o profesor/a.',
  invalid_display_name: 'Pon un nombre (máximo 80 caracteres).',
  user_not_found:
    'No existe ninguna cuenta con ese email. Créala primero en Supabase → Authentication → Users → Add user, y vuelve aquí.',
  member_elsewhere: 'Esa cuenta ya pertenece a otra academia.',
  member_not_found: 'Esa persona no está en el equipo.',
  cannot_change_owner: 'La cuenta maestra no se puede cambiar desde aquí.',
}

export function dbErrorMessage(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return 'Error desconocido.'
  const raw = error.message ?? ''
  for (const [key, msg] of Object.entries(MESSAGES)) {
    if (raw.includes(key)) return msg
  }
  if (error.code === '42501') return MESSAGES.forbidden
  if (error.code === '23505') return 'Ya existe un registro igual.'
  if (error.code === '23514') return 'Algún dato no cumple las reglas (revisa importes, teléfono o email).'
  if (error.code === '23503') return 'No se puede completar: hay datos relacionados.'
  return 'No se ha podido guardar. Inténtalo de nuevo.'
}

/**
 * Texto de un error apto para los registros del servidor (Vercel): sin emails,
 * teléfonos ni valores que vengan de la base de datos. Los registros los ven
 * quienes administran el despliegue, no deben contener datos de alumnos.
 */
export function redactForLog(e: unknown): string {
  const err = e as { message?: unknown; code?: unknown } | null
  const raw = typeof e === 'string' ? e : typeof err?.message === 'string' ? err.message : String(e)
  const code = typeof err?.code === 'string' ? `[${err.code}] ` : ''
  const text = raw
    .replace(/[^\s@"'<>(),;:]+@[^\s@"'<>(),;:]+\.[a-z]{2,}/gi, '[email]')
    .replace(/\+?\d(?:[\s.]?\d){8,14}/g, '[número]')
    .replace(/\(([^()]*)\)=\(([^()]*)\)/g, '($1)=([valor])')
    .replace(/Failing row contains \(.*\)/gi, 'Failing row contains ([fila])')
    .replace(/(syntax for type [\w ]+): "[^"]*"/gi, '$1: "[valor]"')
  return (code + text).slice(0, 300)
}
