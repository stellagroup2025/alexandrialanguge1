import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  dayRangeUtc,
  isIsoDate,
  isoWeekday,
  startOfMonth,
  startOfWeek,
  todayIso,
  zonedParts,
  zonedToUtc,
} from '@/lib/admin/dates'

const TZ = 'Europe/Madrid'

describe('zonedToUtc (Europe/Madrid)', () => {
  it('invierno: UTC+1', () => {
    expect(zonedToUtc('2027-01-15', '18:00', TZ).toISOString()).toBe('2027-01-15T17:00:00.000Z')
  })
  it('verano: UTC+2', () => {
    expect(zonedToUtc('2027-07-15', '18:00', TZ).toISOString()).toBe('2027-07-15T16:00:00.000Z')
  })
  it('día del cambio a horario de verano (28/03/2027)', () => {
    // Antes del cambio (02:00 → 03:00) sigue en UTC+1, después UTC+2
    expect(zonedToUtc('2027-03-28', '01:30', TZ).toISOString()).toBe('2027-03-28T00:30:00.000Z')
    expect(zonedToUtc('2027-03-28', '18:00', TZ).toISOString()).toBe('2027-03-28T16:00:00.000Z')
  })
  it('día del cambio a horario de invierno (31/10/2027)', () => {
    expect(zonedToUtc('2027-10-31', '18:00', TZ).toISOString()).toBe('2027-10-31T17:00:00.000Z')
  })
  it('ida y vuelta conserva la hora local', () => {
    for (const d of ['2027-03-27', '2027-03-28', '2027-03-29', '2027-10-30', '2027-10-31', '2027-11-01']) {
      const utc = zonedToUtc(d, '18:00', TZ)
      expect(zonedParts(utc, TZ)).toMatchObject({ date: d, time: '18:00' })
    }
  })
  it('rechaza fechas u horas inválidas', () => {
    expect(() => zonedToUtc('2027-02-30', '10:00', TZ)).toThrow()
    expect(() => zonedToUtc('2027-02-10', '25:00', TZ)).toThrow()
  })
})

describe('rangos y aritmética de días', () => {
  it('un día con cambio de hora dura 23 h', () => {
    const r = dayRangeUtc('2027-03-28', TZ)
    expect((Date.parse(r.to) - Date.parse(r.from)) / 3600000).toBe(23)
  })
  it('un día normal dura 24 h', () => {
    const r = dayRangeUtc('2027-05-10', TZ)
    expect((Date.parse(r.to) - Date.parse(r.from)) / 3600000).toBe(24)
  })
  it('addDays cruza meses y años', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })
  it('addMonths / startOfMonth / startOfWeek / isoWeekday', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(startOfMonth('2026-12-17')).toBe('2026-12-01')
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30') // domingo → lunes anterior
    expect(isoWeekday('2026-12-07')).toBe(1)
    expect(isoWeekday('2026-12-06')).toBe(7)
  })
  it('todayIso respeta la zona: 23:30 UTC del 31/12 ya es 1/1 en Madrid', () => {
    expect(todayIso(TZ, new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
  })
  it('isIsoDate', () => {
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('hola')).toBe(false)
  })
})
