import { expect, test } from '@playwright/test'

// Regresión de la web pública: siguen respondiendo, sin noindex y con un único
// enlace al panel (el «Acceso profesores» del pie, aprobado).
for (const path of ['/', '/about', '/cursos', '/contacto']) {
  test(`la página pública ${path} sigue igual de accesible`, async ({ page }) => {
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    expect(res?.headers()['x-robots-tag']).toBeUndefined()
    const admin = page.locator('a[href^="/admin"]')
    await expect(admin).toHaveCount(1)
    await expect(page.locator('footer').getByRole('link', { name: 'Acceso profesores' })).toHaveAttribute('href', '/admin/login')
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0)
  })
}
