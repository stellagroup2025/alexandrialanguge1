import { expect, test } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_PASSWORD, login } from './helpers'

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

test('un enlace a un panel sobrevive al inicio de sesión', async ({ page }) => {
  await page.goto('/admin?panel=alumnos')
  await expect(page).toHaveURL(/\/admin\/login\?next=/)
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/admin\?panel=alumnos$/, { timeout: 30_000 })
  await expect(page.getByRole('dialog', { name: 'Alumnos' })).toBeVisible()
})

test('las rutas antiguas abren su panel sobre el calendario', async ({ page }) => {
  await login(page)
  await page.goto('/admin/cobros')
  await expect(page).toHaveURL(/\/admin\?panel=cobros$/)
  await expect(page.getByRole('dialog', { name: 'Cobros' })).toBeVisible()
})

test('con sesión, el login con un error se queda mostrando el motivo (sin bucles)', async ({ page }) => {
  await login(page)
  await page.goto('/admin/login?error=sin_acceso')
  await expect(page).toHaveURL(/\/admin\/login\?error=sin_acceso$/)
  await expect(page.getByText('Esta cuenta no tiene acceso al panel.')).toBeVisible()
})
