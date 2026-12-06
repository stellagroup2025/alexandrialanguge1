/**
 * Equipo de la academia. La base de datos decide qué ve cada uno (RLS); esto
 * sólo decide qué se enseña en pantalla.
 *  - owner: cuenta maestra. Ve todo y gestiona los perfiles. No da clases.
 *  - manager: gerente. Da clases, ve las de todos y gestiona los ajustes.
 *  - teacher: profesor/a. Sólo sus alumnos, clases y cobros.
 */
export type Role = 'owner' | 'manager' | 'teacher'

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Cuenta maestra',
  manager: 'Gerente',
  teacher: 'Profesor/a',
}

/** `admin` es un valor antiguo que la base de datos ya convierte en gerente. */
export function toRole(value: string | null | undefined): Role | null {
  if (value === 'owner' || value === 'manager' || value === 'teacher') return value
  if (value === 'admin') return 'manager'
  return null
}

/** Cuenta maestra y gerente ven a todos los alumnos y gestionan la academia. */
export function seesAll(role: Role) {
  return role === 'owner' || role === 'manager'
}

/** Quién puede quitar o devolver el acceso a quién. */
export function canToggleAccess(me: Role, target: Role, isSelf: boolean) {
  if (isSelf || target === 'owner') return false
  return me === 'owner' || (me === 'manager' && target === 'teacher')
}

export type TeacherOption = { id: string; name: string }
