import { describe, expect, it } from 'vitest'
import { hasLocalHolidays, schoolDayOff, schoolDayOffAny } from '@/lib/admin/school-calendar'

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
  })

  it('los días de cole no se marcan', () => {
    for (const d of ['2026-12-09', '2026-12-22', '2027-01-11', '2027-02-11', '2027-02-16', '2027-03-18', '2027-03-30', '2027-06-18'])
      expect(schoolDayOff(d)).toBeNull()
  })
})

describe('fiestas locales según el municipio del colegio', () => {
  it('Madrid capital: la Almudena sólo con municipio Madrid', () => {
    expect(schoolDayOff('2026-11-09')).toBeNull()
    expect(schoolDayOff('2026-11-09', 'Madrid')).toEqual({ label: 'La Almudena', town: 'Madrid' })
    expect(schoolDayOff('2026-11-09', ' madrid ')?.label).toBe('La Almudena')
    expect(schoolDayOff('2026-11-09', 'Pozuelo de Alarcón')).toBeNull()
  })

  it('lo de toda la Comunidad vale para cualquier municipio', () => {
    expect(schoolDayOff('2027-02-12', 'Pozuelo de Alarcón')?.label).toBe('Semana blanca')
  })

  it('cabecera: fiesta local si algún alumno es de ese municipio', () => {
    expect(schoolDayOffAny('2026-11-09', ['Getafe', null])).toBeNull()
    expect(schoolDayOffAny('2026-11-09', ['Getafe', 'Madrid'])?.label).toBe('La Almudena')
    expect(hasLocalHolidays('MADRID')).toBe(true)
    expect(hasLocalHolidays('Getafe')).toBe(false)
  })
})
