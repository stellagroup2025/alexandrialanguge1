import { describe, expect, it } from 'vitest'
import { nameFromTitle, planImport, repeatedWords } from '@/lib/admin/calendar-import'
import { parseIcs } from '@/lib/admin/ics'

// Calendario de ejemplo (datos inventados) con el formato que exporta Google Calendar.
const ICS = [
  'BEGIN:VCALENDAR',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'VERSION:2.0',
  'X-WR-CALNAME:Clases de inglés',
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Madrid',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'DTSTART:19701025T030000',
  'END:STANDARD',
  'END:VTIMEZONE',
  // Serie semanal martes y jueves 18:00-19:00 con una clase quitada y otra movida.
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Madrid:20261103T180000',
  'DTEND;TZID=Europe/Madrid:20261103T190000',
  'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU,TH',
  'EXDATE;TZID=Europe/Madrid:20261210T180000',
  'UID:serie-ana@google.com',
  'ORGANIZER;CN=Profe:mailto:profe@example.com',
  'ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Ana Ejemplo Ruiz:mailto:Ana.Ejemplo@example.com',
  'ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Profe:mailto:profe@example.com',
  'DESCRIPTION:Únete a la reunión de Zoom<br>https://us02web.zoom.us/j/81234567890?pwd=abc<br><br>Prepara el &quot;essay&quot;\\n',
  'SUMMARY:Clase con Ana Ejemplo - inglés B2',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Recordatorio',
  'TRIGGER:-P0DT0H10M0S',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Madrid:20261215T190000',
  'DTEND;TZID=Europe/Madrid:20261215T200000',
  'RECURRENCE-ID;TZID=Europe/Madrid:20261215T180000',
  'UID:serie-ana@google.com',
  'SUMMARY:Clase con Ana Ejemplo - inglés B2',
  'END:VEVENT',
  // Quincenal los lunes, 45 min, ya terminada antes de hoy: no se importa.
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Madrid:20260105T100000',
  'DTEND;TZID=Europe/Madrid:20260105T104500',
  'RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20260601T215959Z',
  'UID:serie-vieja@google.com',
  'SUMMARY:Luis',
  'END:VEVENT',
  // Quincenal vigente los miércoles con número de repeticiones.
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Madrid:20261125T170000',
  'DTEND;TZID=Europe/Madrid:20261125T173000',
  'RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4',
  'UID:serie-marta@google.com',
  'SUMMARY:Marta Demo (conversación)',
  'END:VEVENT',
  // Clases sueltas en UTC (como las guarda Google).
  'BEGIN:VEVENT',
  'DTSTART:20261211T160000Z',
  'DTEND:20261211T170000Z',
  'UID:suelta-1@google.com',
  'SUMMARY:Inglés Pedro',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261218T160000Z',
  'DTEND:20261218T170000Z',
  'UID:suelta-2@google.com',
  'SUMMARY:Inglés Pedro',
  'END:VEVENT',
  // Algo personal: un evento suelto y uno de día entero.
  'BEGIN:VEVENT',
  'DTSTART:20261220T090000Z',
  'DTEND:20261220T100000Z',
  'UID:dentista@google.com',
  'SUMMARY:Dentista',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20261224',
  'DTEND;VALUE=DATE:20261225',
  'UID:nochebuena@google.com',
  'SUMMARY:Nochebuena',
  'END:VEVENT',
  // Mensual: no se puede convertir en horario semanal.
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Madrid:20261201T120000',
  'DTEND;TZID=Europe/Madrid:20261201T130000',
  'RRULE:FREQ=MONTHLY;BYMONTHDAY=1',
  'UID:mensual@google.com',
  'SUMMARY:Reunión mensual',
  'END:VEVENT',
  // Cancelado.
  'BEGIN:VEVENT',
  'DTSTART:20261222T160000Z',
  'DTEND:20261222T170000Z',
  'STATUS:CANCELLED',
  'UID:cancelada@google.com',
  'SUMMARY:Pedro',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

const NOW = new Date('2026-12-06T12:00:00Z')

describe('leer un .ics de Google Calendar', () => {
  it('lee eventos, zonas, repeticiones, excepciones y asistentes, ignorando alarmas', () => {
    const events = parseIcs(ICS)
    expect(events).toHaveLength(10)
    const ana = events.find((e) => e.uid === 'serie-ana@google.com' && !e.recurrenceId)!
    expect(ana.start).toEqual({ date: '2026-11-03', time: '18:00', tz: 'Europe/Madrid', utc: false })
    expect(ana.rrule).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=TU,TH')
    expect(ana.exdates).toHaveLength(1)
    expect(ana.calendar).toBe('Clases de inglés')
    expect(ana.attendees).toEqual([
      { email: 'ana.ejemplo@example.com', name: 'Ana Ejemplo Ruiz' },
      { email: 'profe@example.com', name: 'Profe' },
    ])
    expect(ana.description).toContain('<br>https://us02web.zoom.us/j/81234567890?pwd=abc')
  })

  it('une las líneas partidas (75 caracteres) y quita los escapes', () => {
    const [e] = parseIcs('BEGIN:VEVENT\r\nUID:x\r\nDTSTART:20261211T160000Z\r\nSUMMARY:Clase con Ana\\, nivel\r\n  avanzado\r\nEND:VEVENT')
    expect(e.summary).toBe('Clase con Ana, nivel avanzado')
  })
})

describe('sacar el nombre del alumno del título', () => {
  it.each([
    ['Clase con Ana Ejemplo - inglés B2', 'Ana Ejemplo'],
    ['Inglés Pedro', 'Pedro'],
    ['Marta Demo (conversación)', 'Marta Demo'],
    ['📚 Clase Luis', 'Luis'],
    ['Lucía de la Fuente', 'Lucía de la Fuente'],
    ['Clase', 'Clase'],
  ])('«%s» → «%s»', (title, name) => expect(nameFromTitle(title)).toBe(name))
})

describe('el nombre de la profesora en todos los títulos', () => {
  const titles = ['Ana B2- C1 Alexandra', 'Jorge -Alexandra', 'Lucía Pérez - Alexandra', 'Pedro Alexandra', 'Ana B2- C1 Alexandra', 'Dentista']
  it('se detecta por repetirse en casi todos y se quita del nombre del alumno', () => {
    const noise = repeatedWords(titles)
    expect([...noise]).toEqual(['alexandra'])
    expect(titles.map((t) => nameFromTitle(t, noise))).toEqual(['Ana', 'Jorge', 'Lucía Pérez', 'Pedro', 'Ana', 'Dentista'])
  })
  it('con pocos títulos o nombres que sólo se repiten un par de veces no se quita nada', () => {
    expect(repeatedWords(['Ana Alexandra', 'Jorge Alexandra']).size).toBe(0)
    expect(repeatedWords(['Ana López', 'Ana B2', 'Jorge', 'Pedro', 'Lucía', 'Marta', 'Luis']).size).toBe(0)
  })
  it('si el título sólo tiene esa palabra, se queda el título', () => {
    expect(nameFromTitle('Alexandra', new Set(['alexandra']))).toBe('Alexandra')
  })
})

describe('plan de importación', () => {
  const plan = planImport(parseIcs(ICS), { timezone: 'Europe/Madrid', now: NOW })
  const byName = (n: string) => plan.groups.find((g) => g.firstName === n)!

  it('convierte la serie semanal en un horario desde la próxima clase, con sus cambios', () => {
    const ana = byName('Ana')
    // Apellidos completos del invitado (el título sólo traía «Ana Ejemplo»).
    expect(ana.lastName).toBe('Ejemplo Ruiz')
    expect(ana.email).toBe('ana.ejemplo@example.com')
    expect(ana.guests).toEqual([{ email: 'ana.ejemplo@example.com', name: 'Ana Ejemplo Ruiz' }])
    expect(ana.calendars).toEqual(['Clases de inglés'])
    expect(ana.titles).toEqual(['Clase con Ana Ejemplo - inglés B2'])
    expect(ana.level).toBe('B2')
    expect(ana.notes).toBe('Únete a la reunión de Zoom\nhttps://us02web.zoom.us/j/81234567890?pwd=abc\n\nPrepara el "essay"')
    expect(ana.meetingUrl).toBe('https://us02web.zoom.us/j/81234567890?pwd=abc')
    expect(ana.suggested).toBe(true)
    expect(ana.series).toEqual([
      {
        weekdays: [2, 4],
        time: '18:00',
        intervalWeeks: 1,
        startsOn: '2026-12-08',
        until: null,
        durationMin: 60,
        exceptions: [
          { originalStart: '2026-12-10T17:00:00.000Z', replacement: null },
          { originalStart: '2026-12-15T17:00:00.000Z', replacement: { start: '2026-12-15T18:00:00.000Z', durationMin: 60 } },
        ],
      },
    ])
  })

  it('las quincenales mantienen su semana y con COUNT se calcula la última fecha', () => {
    expect(byName('Marta').series).toEqual([
      { weekdays: [3], time: '17:00', intervalWeeks: 2, startsOn: '2026-12-09', until: '2027-01-06', durationMin: 30, exceptions: [] },
    ])
  })

  it('las clases sueltas futuras se agrupan por alumno; lo personal queda sin marcar', () => {
    const pedro = byName('Pedro')
    expect(pedro.singles).toEqual([
      { start: '2026-12-11T16:00:00.000Z', durationMin: 60 },
      { start: '2026-12-18T16:00:00.000Z', durationMin: 60 },
    ])
    expect(pedro.suggested).toBe(true)
    expect(byName('Dentista').suggested).toBe(false)
    expect(plan.groups.map((g) => g.firstName)).toEqual(['Ana', 'Marta', 'Pedro', 'Dentista'])
  })

  it('cuenta lo que no se importa: pasado, días enteros, cancelados y repeticiones no semanales', () => {
    expect(plan.skipped).toEqual({ past: 1, allDay: 1, cancelled: 1, unsupported: 1 })
  })
})
