import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado (Ana Ejemplo, Luis Prueba, Marta Demo).
test('clase en grupo: varios alumnos y un precio, un bloque en el calendario', async ({ page }) => {
  await login(page, '/admin?v=dia', /\/admin\?v=dia$/)
  await page.getByRole('button', { name: 'Crear', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Nueva clase' })
  await dialog.getByRole('radio', { name: 'En grupo' }).click()
  await dialog.getByRole('checkbox', { name: 'Ana Ejemplo' }).check()
  await dialog.getByRole('checkbox', { name: 'Marta Demo' }).check()
  await expect(dialog.getByText('2 elegidos')).toBeVisible()
  await dialog.getByLabel('Hora').fill('12:00')
  await dialog.getByLabel('Precio por alumno').fill('15')
  await expect(dialog.getByText(/2 × 15,00\s€ = 30,00\s€/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Guardar' }).click()
  // Si se solapa con otra clase, se guarda igualmente.
  const anyway = dialog.getByRole('button', { name: 'Guardar igualmente' })
  if (await anyway.isVisible().catch(() => false)) await anyway.click()
  await expect(page.getByText('Clase en grupo creada: 2 alumnos.')).toBeVisible()

  const block = page.getByRole('button', { name: /^Grupo: Ana, Marta, 12:00, (2 alumnos · 30,00\s€|Sin finalizar \(2\/2\))$/ })
  await expect(block).toBeVisible()
  await block.click()
  const sheet = page.getByRole('dialog', { name: /12:00$/ })
  const list = sheet.getByRole('list', { name: 'Alumnos del grupo' })
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await list.getByRole('button', { name: /Marta Demo/ }).click()
  await expect(sheet.getByRole('link', { name: 'Ver todo sobre Marta' })).toBeVisible()
})
