import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('cada alumno tiene su color en el calendario y se puede cambiar', async ({ page }) => {
  await login(page, '/admin?v=semana', /v=semana$/)
  const luis = page.getByRole('button', { name: /^Luis Prueba, 17:00, / }).first()
  const ana = page.getByRole('button', { name: /^Ana Ejemplo, 18:00, / }).first()
  // Color automático: cada alumno el suyo, y distinto entre ellos.
  const colorOf = async (l: typeof luis) => ((await l.getAttribute('class')) ?? '').match(/(?:^|\s)bg-(\S+)/)?.[1]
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
  const target = before === 'violet-200' ? { name: 'Rosa', cls: /\bbg-rose-200\b/ } : { name: 'Violeta', cls: /\bbg-violet-200\b/ }
  await form.getByRole('button', { name: target.name, exact: true }).click()
  // El alumno del seed no tiene email y ahora es obligatorio: se pide al editar.
  await form.getByLabel('Email (alumno o familia) *').fill('luis@example.com')
  await form.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(form).toBeHidden()

  await page.goto('/admin?v=semana')
  await expect(page.getByRole('button', { name: /^Luis Prueba, 17:00, / }).first()).toHaveClass(target.cls)
})

test('un alumno nuevo recibe un color que no tiene ningún otro', async ({ page }) => {
  await login(page, '/admin?panel=alumnos', /panel=alumnos$/)
  await page.getByRole('dialog', { name: 'Alumnos' }).getByRole('button', { name: 'Nuevo alumno' }).click()
  const form = page.getByRole('dialog', { name: 'Nuevo alumno' })
  await form.getByLabel('Nombre *').fill('Colorín')
  await form.getByLabel('Apellidos').fill('Nuevo')
  await form.getByLabel('Email (alumno o familia) *').fill('colorin@example.com')
  await form.getByRole('button', { name: 'Crear alumno' }).click()
  await expect(page).toHaveURL(/\/admin\?alumno=/)

  await page.goto('/admin?panel=alumnos')
  const list = page.getByRole('dialog', { name: 'Alumnos' })
  await expect(list.getByText('Colorín Nuevo')).toBeVisible()
  // El círculo con las iniciales lleva el color del alumno.
  const avatars = await list.locator('div.h-9.w-9.rounded-full').evaluateAll((els) =>
    els.map((el) => ({ row: el.parentElement?.textContent ?? '', bg: el.className.match(/(?:^|\s)bg-\S+/)?.[0]?.trim() ?? '' })),
  )
  const mine = avatars.find((a) => a.row.includes('Colorín'))
  expect(mine?.bg).toBeTruthy()
  expect(avatars.filter((a) => a.bg === mine!.bg)).toHaveLength(1)
})
