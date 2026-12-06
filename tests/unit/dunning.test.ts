import { describe, expect, it } from 'vitest'
import { debtDetail, reminderAge } from '@/lib/admin/dunning'
import { renderTemplate } from '@/lib/admin/whatsapp'

const PENDING = 'Hola {nombre}! Te recuerdo que tienes pendiente {saldo}:\n{detalle}\nPuedes pagarlo por Bizum o transferencia. ¡Gracias!'
const nbsp = (s: string) => s.replace(/ €/g, ' €')

describe('recobro: detalle de lo pendiente', () => {
  it('lista lo pendiente de lo más antiguo a lo más reciente', () => {
    const text = debtDetail([
      { description: 'Clase 02/12/2026 18:00', due_date: '2026-12-02', open_cents: 2000 },
      { description: 'Mensualidad 11/2026', due_date: '2026-11-01', open_cents: 8000 },
      { description: 'Clase 01/12/2026 18:00', due_date: '2026-12-01', open_cents: 0 },
    ])
    expect(text).toBe(nbsp('· Mensualidad 11/2026: 80,00 €\n· Clase 02/12/2026 18:00: 20,00 €'))
  })

  it('con muchas, corta y dice cuántas faltan', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ description: `Clase ${i + 1}`, due_date: `2026-11-${String(i + 1).padStart(2, '0')}`, open_cents: 100 }))
    const lines = debtDetail(many, 10).split('\n')
    expect(lines).toHaveLength(11)
    expect(lines[10]).toBe('· y 2 más')
  })

  it('el mensaje de pago pendiente incluye el detalle', () => {
    expect(renderTemplate(PENDING, { nombre: 'Ana', saldo: '40 €', detalle: '· Clase 1: 20 €\n· Clase 2: 20 €' })).toBe(
      'Hola Ana! Te recuerdo que tienes pendiente 40 €:\n· Clase 1: 20 €\n· Clase 2: 20 €\nPuedes pagarlo por Bizum o transferencia. ¡Gracias!',
    )
  })

  it('sin detalle, la línea desaparece y no queda un «:» colgando', () => {
    expect(renderTemplate(PENDING, { nombre: 'Ana', saldo: '40 €' })).toBe(
      'Hola Ana! Te recuerdo que tienes pendiente 40 €.\nPuedes pagarlo por Bizum o transferencia. ¡Gracias!',
    )
  })
})

describe('recobro: cuándo se reclamó', () => {
  it.each([
    [null, 'Sin reclamar'],
    ['2026-12-06T08:00:00Z', 'Reclamado hoy'],
    // 23:30 UTC del día 5 son las 00:30 del día 6 en Madrid.
    ['2026-12-05T23:30:00Z', 'Reclamado hoy'],
    ['2026-12-05T10:00:00Z', 'Reclamado ayer'],
    ['2026-11-30T10:00:00Z', 'Reclamado hace 6 días'],
  ])('%s → %s', (iso, label) => {
    expect(reminderAge(iso, '2026-12-06', 'Europe/Madrid')).toBe(label)
  })
})

describe('enlaces de WhatsApp en el ordenador (sin la pantalla previa de wa.me)', () => {
  it('WhatsApp Web y la app de escritorio abren el chat con el texto escrito', async () => {
    const { whatsappWebLink, whatsappDesktopLink } = await import('@/lib/admin/whatsapp')
    expect(whatsappWebLink('+34600000003', 'Hola Ana! 20 €')).toBe('https://web.whatsapp.com/send?phone=34600000003&text=Hola%20Ana!%2020%20%E2%82%AC')
    expect(whatsappDesktopLink('+34600000003', 'Hola')).toBe('whatsapp://send?phone=34600000003&text=Hola')
  })
})
