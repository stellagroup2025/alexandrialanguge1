import { describe, expect, it } from 'vitest'
import { schoolDayOff } from '@/lib/admin/school-calendar'

describe('calendario escolar de Madrid 2026/2027', () => {
  it('marca vacaciones, puentes y no lectivos de la orden', () => {
    expect(schoolDayOff('2026-12-07')?.label).toBe('Puente de diciembre')
    expect(schoolDayOff('2026-12-23')?.label).toBe('Navidad')
    expect(schoolDayOff('2027-01-06')?.label).toBe('Navidad')
    expect(schoolDayOff('2027-01-08')?.label).toBe('Día no lectivo')
    expect(schoolDayOff('2027-02-12')?.label).toBe('Semana blanca')
    expect(schoolDayOff('2027-02-15')?.label).toBe('Semana blanca')
    expect(schoolDayOff('2027-03-19')?.label).toBe('San José')
    expect(schoolDayOff('2027-03-28')?.label).toBe('Semana Santa')
    expect(schoolDayOff('2027-03-29')?.label).toBe('Día no lectivo')
    expect(schoolDayOff('2026-11-09')?.label).toBe('La Almudena')
  })

  it('los días de cole no se marcan', () => {
    for (const d of ['2026-12-09', '2026-12-22', '2027-01-11', '2027-02-11', '2027-02-16', '2027-03-18', '2027-03-30', '2027-06-18'])
      expect(schoolDayOff(d)).toBeNull()
  })
})
