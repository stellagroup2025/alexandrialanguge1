import { describe, expect, it } from 'vitest'
import { centsToInput, formatCents, parseEurosToCents } from '@/lib/admin/money'
import { normalizePhone, renderTemplate, whatsappLink } from '@/lib/admin/whatsapp'
import { centsToCsv, csvCell, toCsv } from '@/lib/admin/csv'
import { resolvePeriod } from '@/lib/admin/periods'

describe('dinero en céntimos', () => {
  it.each([
    ['20', 2000],
    ['20,5', 2050],
    ['20,50', 2050],
    ['20.50', 2050],
    ['0,1', 10],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['1.234', 123400],
    ['12 €', 1200],
    ['-5', -500],
    ['1.234.567', 123456700],
    ['1.234.567,89', 123456789],
  ])('parseEurosToCents(%s) = %i', (input, expected) => {
    expect(parseEurosToCents(input)).toBe(expected)
  })
  it.each(['', 'abc', '1,234,5', '12,345', '1.2.3,4567'])('rechaza %s', (input) => {
    expect(parseEurosToCents(input)).toBeNull()
  })
  it('evita errores de coma flotante (0,1 + 0,2)', () => {
    expect(parseEurosToCents('0,1')! + parseEurosToCents('0,2')!).toBe(30)
  })
  it('formatea en euros', () => {
    expect(formatCents(123456).replace(/\s/g, ' ')).toBe('1234,56 €')
    expect(formatCents(1234567).replace(/\s/g, ' ')).toBe('12.345,67 €')
    expect(centsToInput(2050)).toBe('20,50')
    expect(centsToInput(2000)).toBe('20')
  })
})

describe('WhatsApp', () => {
  it('normaliza teléfonos', () => {
    expect(normalizePhone('600 11 22 33')).toBe('+34600112233')
    expect(normalizePhone('0044 7700 900123')).toBe('+447700900123')
    expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100')
    expect(normalizePhone('123')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })
  it('genera enlaces wa.me codificados', () => {
    const link = whatsappLink('+34600112233', 'Hola Ana! ¿Clase a las 18:00? 20 € & gracias')
    expect(link.startsWith('https://wa.me/34600112233?text=')).toBe(true)
    expect(decodeURIComponent(link.split('text=')[1])).toBe('Hola Ana! ¿Clase a las 18:00? 20 € & gracias')
    expect(link).not.toContain(' ')
  })
  it('rellena plantillas y elimina variables vacías', () => {
    expect(renderTemplate('Hola {nombre}! Clase el {fecha} a las {hora}. {enlace}', { nombre: 'Ana', fecha: 'lunes', hora: '18:00' })).toBe(
      'Hola Ana! Clase el lunes a las 18:00.',
    )
  })
})

describe('CSV para la gestoría', () => {
  it('formatea importes con coma decimal', () => {
    expect(centsToCsv(2050)).toBe('20,50')
    expect(centsToCsv(-500)).toBe('-5,00')
    expect(centsToCsv(7)).toBe('0,07')
  })
  it('neutraliza fórmulas y escapa separadores', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell(12)).toBe('12')
  })
  it('incluye BOM y CRLF', () => {
    const csv = toCsv(['A', 'B'], [['1', '2']])
    expect(csv.startsWith('﻿A;B\r\n1;2')).toBe(true)
  })
})

describe('periodos de informes', () => {
  it('mes, semana y personalizado', () => {
    expect(resolvePeriod('mes', undefined, undefined, '2026-12-05')).toEqual({ key: 'mes', from: '2026-12-01', to: '2027-01-01' })
    expect(resolvePeriod('semana', undefined, undefined, '2026-12-05')).toEqual({ key: 'semana', from: '2026-11-30', to: '2026-12-07' })
    expect(resolvePeriod('mes-anterior', undefined, undefined, '2026-12-05')).toEqual({ key: 'mes-anterior', from: '2026-11-01', to: '2026-12-01' })
    expect(resolvePeriod('rango', '2026-10-01', '2026-10-31', '2026-12-05')).toEqual({ key: 'rango', from: '2026-10-01', to: '2026-11-01' })
    // rango inválido → mes actual
    expect(resolvePeriod('rango', '2026-10-31', '2026-10-01', '2026-12-05').key).toBe('mes')
  })
})
