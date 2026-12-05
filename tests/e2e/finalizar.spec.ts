import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado: hoy hay una clase de Ana a las 19:30 (20 €).
test('finalizar una clase cobrada por Bizum es inmediato y queda reflejado', async ({ page }) => {
  await login(page)
  const card = page.getByRole('article', { name: /Clase de Ana .* a las 19:30/ })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Finalizar' }).click()

  const dialog = page.getByRole('dialog', { name: 'Finalizar clase' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('radio', { name: 'Recibido por Bizum' }).check()
  await dialog.getByRole('button', { name: 'Confirmar' }).click()
  await expect(dialog).toBeHidden()

  await expect(card.getByText('Realizada')).toBeVisible()
  await expect(card.getByText('Cobrada')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Finalizar' })).toHaveCount(0)
})
