import { describe, expect, it } from 'vitest'
import { gmailComposeLink, mailtoLink } from '@/lib/admin/email'

const draft = { to: 'ana@example.com', subject: 'Recordatorio de clase', body: 'Hola Ana!\nMañana a las 18:00 & con enlace' }

describe('enlaces de email', () => {
  it('Gmail: abre la ventana de redactar con destinatario, asunto y texto', () => {
    const url = new URL(gmailComposeLink(draft))
    expect(url.origin + url.pathname).toBe('https://mail.google.com/mail/')
    expect(url.searchParams.get('view')).toBe('cm')
    expect(url.searchParams.get('to')).toBe('ana@example.com')
    expect(url.searchParams.get('su')).toBe('Recordatorio de clase')
    expect(url.searchParams.get('body')).toBe(draft.body)
  })
  it('mailto: codifica asunto y texto (saltos de línea, acentos, &)', () => {
    const link = mailtoLink(draft)
    expect(link.startsWith('mailto:ana@example.com?subject=Recordatorio%20de%20clase&body=')).toBe(true)
    expect(decodeURIComponent(link.split('body=')[1])).toBe(draft.body)
  })
})

describe('enlaces de videollamada', () => {
  it('nombre del servicio y enlace corto sin contraseña', async () => {
    const { meetingName, meetingShort } = await import('@/lib/admin/meeting')
    expect(meetingName('https://us06web.zoom.us/j/81234567890?pwd=abc')).toBe('Zoom')
    expect(meetingName('https://meet.google.com/abc-defg-hij')).toBe('Google Meet')
    expect(meetingName('https://example.com/sala')).toBe('Videollamada')
    expect(meetingName('no es un enlace')).toBe('Videollamada')
    expect(meetingShort('https://us06web.zoom.us/j/81234567890?pwd=abc')).toBe('us06web.zoom.us/j/81234567890')
  })
})
