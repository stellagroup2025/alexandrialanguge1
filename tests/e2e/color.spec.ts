import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('cada alumno tiene su color en el calendario y se puede cambiar', async ({ page }) => {
  await login(page, '/admin?v=semana', /v=semana$/)
  const luis = page.getByRole('button', { name: /^Luis Prueba, 17:00, / }).first()
  const ana = page.getByRole('button', { name: /^Ana Ejemplo, 18:00, / }).first()
  // Color automático: cada alumno el suyo, y distinto entre ellos.
  const colorOf = async (l: typeof luis) => ((await l.getAttribute('class')) ?? '').match(/\bbg-([a-z]+)-(?:100|200)\b/)?.[1]
  const before = await colorOf(luis)
  expect(before).toBeTruthy()
  expect(await colorOf(ana)).not.toBe(before)

  // Se elige otro color en la ficha del alumno.
  await page.goto('/admin?panel=alumnos')
  await page.getByRole('dialog', { name: 'Alumnos' }).getByText('Luis Prueba').click()
  const ficha = page.getByRole('dialog', { name: 'Luis Prueba' })
  await ficha.getByRole('button', { name: 'Más acciones' }).first().click()
  await page.getByRole('menuitem', { name: 'Editar datos' }).click()
  const form = page.getByRole('dialog', { name: 'Editar alumno' })
  const target = before === 'violet' ? { name: 'Rosa', cls: /\bbg-pink-100\b/ } : { name: 'Violeta', cls: /\bbg-violet-100\b/ }
  await form.getByRole('button', { name: target.name, exact: true }).click()
  await form.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(form).toBeHidden()

  await page.goto('/admin?v=semana')
  await expect(page.getByRole('button', { name: /^Luis Prueba, 17:00, / }).first()).toHaveClass(target.cls)
})
