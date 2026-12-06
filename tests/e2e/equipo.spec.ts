import { expect, test } from '@playwright/test'
import { login, MANAGER, TEACHER } from './helpers'

/**
 * Equipo (seed local): profe@ es la cuenta maestra; la gerente tiene a Ana y
 * Luis; el profesor, a Marta. La base de datos ya lo prueba a fondo
 * (supabase/tests/roles_test.sql); aquí, lo que ve cada uno en pantalla.
 */

test('el profesor sólo ve a sus alumnos y no ve los ajustes de la academia', async ({ page }) => {
  await login(page, '/admin?panel=alumnos', /\/admin\?panel=alumnos$/, TEACHER)
  const list = page.getByRole('dialog', { name: 'Alumnos' })
  await expect(list.getByText('Marta Demo')).toBeVisible()
  await expect(list.getByText('Ana Ejemplo')).toHaveCount(0)
  await expect(list.getByText('Luis Prueba')).toHaveCount(0)
  await expect(list.getByRole('link', { name: 'Contactos de la web' })).toHaveCount(0)

  await page.goto('/admin?panel=ajustes')
  const settings = page.getByRole('dialog', { name: 'Ajustes' })
  await expect(settings.getByText('Profesor/a', { exact: false })).toBeVisible()
  await expect(settings.getByRole('heading', { name: 'Cuenta' })).toBeVisible()
  await expect(settings.getByRole('heading', { name: 'Preferencias' })).toHaveCount(0)
  await expect(settings.getByRole('heading', { name: 'Equipo' })).toHaveCount(0)
  // Su verificación en dos pasos es opcional (sólo es obligatoria para la cuenta maestra).
  await expect(page).toHaveURL(/\/admin\?panel=ajustes$/)
})

test('la gerente ve a todos y puede quitar y devolver el acceso a un profesor', async ({ page }) => {
  await login(page, '/admin?panel=ajustes', /\/admin\?panel=ajustes$/, MANAGER)
  const settings = page.getByRole('dialog', { name: 'Ajustes' })
  await settings.getByRole('tab', { name: 'Equipo' }).click()
  await expect(settings.getByRole('heading', { name: 'Equipo' })).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Añadir persona' })).toHaveCount(0)

  const row = settings.getByRole('listitem').filter({ hasText: 'Profesor Demo' })
  const owner = settings.getByRole('listitem').filter({ hasText: 'Cuenta maestra' })
  await expect(owner.getByRole('button')).toHaveCount(0)

  page.on('dialog', (d) => d.accept())
  try {
    await row.getByRole('button', { name: 'Quitar acceso' }).click()
    await expect(row.getByText('Sin acceso')).toBeVisible()
  } finally {
    await row.getByRole('button', { name: 'Devolver acceso' }).click()
    await expect(row.getByText('Con acceso')).toBeVisible()
  }

  await page.goto('/admin?panel=alumnos')
  const list = page.getByRole('dialog', { name: 'Alumnos' })
  for (const name of ['Ana Ejemplo', 'Luis Prueba', 'Marta Demo']) await expect(list.getByText(name)).toBeVisible()
})

test('la cuenta maestra ve de quién es cada alumno y filtra el calendario por profesor', async ({ page }) => {
  await login(page)
  const filter = page.getByLabel('Profesor')
  await expect(filter).toBeVisible()
  await filter.selectOption({ label: 'Profesor Demo' })
  await expect(page).toHaveURL(/prof=00000000-0000-4000-8000-000000000004/)

  await page.goto('/admin?panel=alumnos')
  await page.getByRole('dialog', { name: 'Alumnos' }).getByText('Ana Ejemplo').click()
  await expect(page.getByRole('dialog', { name: 'Ana Ejemplo' }).getByText('Gerente Demo')).toBeVisible()

  await page.goto('/admin?panel=ajustes&s=equipo')
  await expect(page.getByRole('dialog', { name: 'Ajustes' }).getByRole('button', { name: 'Añadir persona' })).toBeVisible()
})
