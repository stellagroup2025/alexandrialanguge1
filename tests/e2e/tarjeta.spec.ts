import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Como en Google Calendar: al pulsar una clase se abre su tarjeta pegada al bloque,
// sin cambiar de pantalla, en la vista de semana y en la de mes.
test('la clase se abre en una tarjeta junto al bloque, en semana y en mes', async ({ page }) => {
  await login(page, '/admin?v=semana', /v=semana$/)
  const block = page.getByRole('button', { name: /^Marta Demo, 10:00, / }).first()
  await block.click()
  const card = page.getByRole('dialog').filter({ has: page.getByRole('article', { name: /Clase de Marta Demo a las 10:00/ }) })
  await expect(card).toBeVisible()
  await expect(block).toHaveAttribute('aria-expanded', 'true')
  // Pegada al bloque (no una ventana centrada): empieza a su derecha o acaba a su izquierda.
  const b = (await block.boundingBox())!
  const c = (await card.boundingBox())!
  expect(c.x >= b.x + b.width || c.x + c.width <= b.x).toBe(true)

  // Lo que se abre desde la tarjeta no la cierra.
  await card.getByRole('button', { name: 'Finalizar' }).click()
  const finish = page.getByRole('dialog', { name: 'Finalizar clase' })
  await expect(finish).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(finish).toBeHidden()
  await expect(card).toBeVisible()

  // Un clic fuera la cierra y no crea una clase en el hueco.
  await page.locator('[data-day]').last().click({ position: { x: 20, y: 20 } })
  await expect(card).toBeHidden()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // En la vista de mes, igual: tarjeta sobre el mes, sin ir al día.
  await page.goto('/admin?v=mes')
  await page.getByRole('button', { name: /^Marta Demo, 10:00, / }).first().click()
  await expect(card).toBeVisible()
  await expect(page).toHaveURL(/v=mes$/)
  await card.getByRole('button', { name: 'Cerrar' }).click()
  await expect(card).toBeHidden()
})
