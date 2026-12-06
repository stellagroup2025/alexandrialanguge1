import { expect, test } from '@playwright/test'
import { login, TEACHER } from './helpers'

/** AAAAMMDD de dentro de `days` días (UTC). */
function ymd(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10).replace(/-/g, '')
}

/** Calendario inventado como el que exporta Google: una clase semanal y algo personal. */
function ics() {
  const start = ymd(7)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `DTSTART;TZID=Europe/Madrid:${start}T073000`,
    `DTEND;TZID=Europe/Madrid:${start}T080000`,
    'RRULE:FREQ=WEEKLY;COUNT=3',
    'UID:importada-e2e@google.com',
    'SUMMARY:Clase con Olga Importada',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `DTSTART:${ymd(9)}T090000Z`,
    `DTEND:${ymd(9)}T100000Z`,
    'UID:personal-e2e@google.com',
    'SUMMARY:Dentista',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

test('importar de Google Calendar: revisar, importar y repetir sin duplicar', async ({ page }) => {
  await login(page, '/admin?panel=alumnos', /\/admin\?panel=alumnos$/, TEACHER)
  await page.getByRole('link', { name: 'Importar de Google Calendar' }).click()
  const panel = page.getByRole('dialog', { name: 'Importar de Google Calendar' })
  const file = { name: 'calendario.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics()) }

  await panel.locator('#ics-file').setInputFiles(file)
  await expect(panel.getByText('Clase con Olga Importada')).toBeVisible()
  await expect(panel.getByText(/a las 07:30 · 30 min · cada semana/)).toBeVisible()
  await expect(panel.getByLabel('Nombre')).toHaveValue('Olga')
  await expect(panel.getByLabel('Apellidos')).toHaveValue('Importada')
  // Lo personal queda aparte y sin marcar.
  await expect(panel.getByText('Otros eventos sueltos (1)')).toBeVisible()

  await panel.getByRole('button', { name: 'Importar 1 alumno' }).click()
  await expect(panel.getByText('1 alumno nuevo · 3 clases nuevas en el calendario.')).toBeVisible()

  // Otra vez el mismo archivo: reconoce a la alumna y no duplica nada.
  await page.goto('/admin?panel=importar')
  await page.getByRole('dialog', { name: 'Importar de Google Calendar' }).locator('#ics-file').setInputFiles(file)
  const again = page.getByRole('dialog', { name: 'Importar de Google Calendar' })
  await expect(again.getByLabel('Alumno')).toHaveValue(/[0-9a-f-]{36}/)
  await again.getByRole('button', { name: 'Importar 1 alumno' }).click()
  await expect(again.getByText(/0 alumnos nuevos y 1 que ya tenías · 0 clases nuevas.* 1 horarios o clases ya estaban/)).toBeVisible()

  await page.goto('/admin?panel=alumnos')
  await expect(page.getByRole('dialog', { name: 'Alumnos' }).getByText('Olga Importada')).toHaveCount(1)
})
