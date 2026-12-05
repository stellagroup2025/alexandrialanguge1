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
