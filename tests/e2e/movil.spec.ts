import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('en móvil todo cabe en una pantalla: calendario del día y paneles', async ({ page }) => {
  await login(page)
  const nav = page.getByRole('navigation', { name: 'Panel' })
  for (const label of ['Alumnos', 'Cobros', 'Ajustes']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible()
  }
  await expect(page.getByRole('navigation', { name: 'Días de la semana' }).filter({ visible: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Nueva clase' })).toBeVisible()

  for (const q of ['', '?v=semana', '?v=mes', '?panel=alumnos', '?panel=cobros', '?panel=ajustes', '?panel=pendientes']) {
    await page.goto(`/admin${q}`)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `desbordamiento en /admin${q}`).toBeLessThanOrEqual(1)
  }
})
