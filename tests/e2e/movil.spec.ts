import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('en móvil hay navegación inferior y no hay desbordamiento horizontal', async ({ page }) => {
  await login(page)
  const nav = page.getByRole('navigation', { name: 'Panel' }).filter({ visible: true })
  await expect(nav).toHaveCount(1)
  for (const label of ['Hoy', 'Agenda', 'Alumnos', 'Cobros']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible()
  }
  for (const path of ['/admin', '/admin/agenda?vista=semana', '/admin/alumnos', '/admin/cobros', '/admin/ajustes']) {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `desbordamiento en ${path}`).toBeLessThanOrEqual(1)
  }
})
