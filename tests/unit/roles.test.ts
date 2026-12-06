import { describe, expect, it } from 'vitest'
import { canToggleAccess, seesAll, toRole } from '@/lib/admin/roles'

describe('roles del equipo', () => {
  it('convierte el rol antiguo y rechaza valores raros', () => {
    expect(toRole('owner')).toBe('owner')
    expect(toRole('admin')).toBe('manager')
    expect(toRole('teacher')).toBe('teacher')
    expect(toRole('superadmin')).toBeNull()
    expect(toRole(null)).toBeNull()
  })
  it('sólo la cuenta maestra y la gerencia ven a todos', () => {
    expect(seesAll('owner')).toBe(true)
    expect(seesAll('manager')).toBe(true)
    expect(seesAll('teacher')).toBe(false)
  })
  it('quitar el acceso: la gerencia sólo a profesores; nadie a la cuenta maestra ni a sí mismo', () => {
    expect(canToggleAccess('owner', 'manager', false)).toBe(true)
    expect(canToggleAccess('owner', 'teacher', false)).toBe(true)
    expect(canToggleAccess('owner', 'owner', true)).toBe(false)
    expect(canToggleAccess('manager', 'teacher', false)).toBe(true)
    expect(canToggleAccess('manager', 'manager', false)).toBe(false)
    expect(canToggleAccess('manager', 'owner', false)).toBe(false)
    expect(canToggleAccess('manager', 'manager', true)).toBe(false)
    expect(canToggleAccess('teacher', 'teacher', false)).toBe(false)
  })
})
