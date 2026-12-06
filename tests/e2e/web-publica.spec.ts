import { expect, test } from '@playwright/test'

// Regresión de la web pública: siguen respondiendo, sin enlaces al panel ni noindex.
for (const path of ['/', '/about', '/cursos', '/contacto']) {
  test(`la página pública ${path} sigue igual de accesible`, async ({ page }) => {
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    expect(res?.headers()['x-robots-tag']).toBeUndefined()
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0)
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0)
  })
}
