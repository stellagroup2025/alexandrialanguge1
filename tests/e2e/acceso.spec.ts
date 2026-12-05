import { expect, test } from '@playwright/test'
import { ADMIN_EMAIL, login } from './helpers'

test('las rutas del panel exigen sesión', async ({ page }) => {
  for (const path of ['/admin', '/admin/agenda', '/admin/alumnos', '/admin/cobros', '/admin/ajustes']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/admin\/login/)
  }
})

test('el panel no se indexa', async ({ request }) => {
  const res = await request.get('/admin/login')
  expect(res.headers()['x-robots-tag']).toContain('noindex')
  expect(res.headers()['cache-control']).toContain('no-store')
  const robots = await (await request.get('/robots.txt')).text()
  expect(robots).toMatch(/Disallow: \/admin/)
})

test('la exportación CSV no es accesible sin sesión', async ({ request }) => {
  const res = await request.get('/admin/cobros/exportar', { maxRedirects: 0 })
  expect([302, 303, 307, 308]).toContain(res.status())
})

test('credenciales incorrectas muestran un error claro', async ({ page }) => {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Contraseña').fill('contraseña-incorrecta')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('inicio de sesión y vuelta a la página pedida', async ({ page }) => {
  await login(page, '/admin/alumnos')
  await expect(page.getByRole('heading', { name: 'Alumnos' })).toBeVisible()
})
