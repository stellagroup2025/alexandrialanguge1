import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado: hoy hay una clase de Ana a las 19:30 (20 €).
test('desde el calendario: tocar la clase, finalizar con Bizum y verla cobrada', async ({ page }) => {
  await login(page)
  const block = page.getByRole('button', { name: /^Ana Ejemplo, 19:30, / })
  await expect(block).toBeVisible()
  await block.click()

  const sheet = page.getByRole('dialog').filter({ has: page.getByRole('article', { name: /Clase de Ana .* a las 19:30/ }) })
  await sheet.getByRole('button', { name: 'Finalizar' }).click()

  const finish = page.getByRole('dialog', { name: 'Finalizar clase' })
  await finish.getByRole('radio', { name: 'Recibido por Bizum' }).check()
  await finish.getByRole('button', { name: 'Confirmar' }).click()
  await expect(finish).toBeHidden()

  // Cobrada en el momento: ofrece mandarle la confirmación (sólo abre WhatsApp, no envía nada).
  const confirm = page.getByRole('dialog', { name: 'Mensaje a Ana' })
  await expect(confirm.getByText(/Clase finalizada y 20,00\s€ cobrados\. ¿Le mandas la confirmación\?/)).toBeVisible()
  await expect(confirm.getByLabel('Mensaje (puedes editarlo)')).toHaveValue(/He recibido tu pago de 20,00\s€/)
  // En el ordenador abre WhatsApp Web directo, con el teléfono y el texto.
  await expect(confirm.getByRole('link', { name: 'Abrir en WhatsApp Web' })).toHaveAttribute('href', /^https:\/\/web\.whatsapp\.com\/send\?phone=\d+&text=Hola%20Ana!/)
  await expect(confirm.getByRole('link', { name: 'Abrir en la app de WhatsApp del ordenador' })).toHaveAttribute('href', /^whatsapp:\/\/send\?phone=\d+&text=/)
  await confirm.getByRole('button', { name: 'Close' }).or(confirm.getByRole('button', { name: 'Cerrar' })).first().click()
  await expect(confirm).toBeHidden()

  await expect(sheet.getByText('Realizada')).toBeVisible()
  await expect(sheet.getByText('Cobrada')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Ana Ejemplo, 19:30, ✓ Cobrada' })).toBeVisible()
})

test('tocar un hueco libre abre una clase nueva con esa fecha y hora', async ({ page }) => {
  await login(page, '/admin?v=dia', /\/admin\?v=dia$/)
  const grid = page.locator('[role="presentation"]').first()
  const box = (await grid.boundingBox())!
  // 08:00 es el inicio de la rejilla; 54 px por hora → 11:00 a 3 h del borde.
  await grid.click({ position: { x: box.width / 2, y: 3 * 54 + 10 } })
  const dialog = page.getByRole('dialog', { name: 'Nueva clase' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Hora')).toHaveValue('11:00')
})

test('filtrar el calendario por alumnos: sólo sus clases, también en la vista de mes', async ({ page }) => {
  await login(page, '/admin?v=mes', /\/admin\?v=mes$/)
  await expect(page.getByText(/^\d\d:\d\d Luis$/).first()).toBeVisible()
  await page.getByRole('button', { name: /^Filtrar por alumno/ }).click()
  await page.getByRole('checkbox', { name: 'Ana Ejemplo' }).check()
  await expect(page).toHaveURL(/al=[0-9a-f-]{36}/)
  await expect(page.getByRole('button', { name: 'Filtrar por alumno: Ana Ejemplo' })).toBeVisible()
  await expect(page.getByText(/^\d\d:\d\d Ana$/).first()).toBeVisible()
  await expect(page.getByText(/^\d\d:\d\d Luis$/)).toHaveCount(0)

  await page.getByRole('checkbox', { name: 'Luis Prueba' }).check()
  await expect(page.getByRole('button', { name: 'Filtrar por alumno: 2 alumnos' })).toBeVisible()
  await expect(page.getByText(/^\d\d:\d\d Luis$/).first()).toBeVisible()

  await page.getByRole('button', { name: 'Ver todos los alumnos' }).click()
  await expect(page.getByRole('button', { name: 'Filtrar por alumno: Todos los alumnos' })).toBeVisible()
})
