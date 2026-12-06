import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('el panel se cambia a inglés y vuelve a español', async ({ page }) => {
  await login(page, '/admin?v=semana', /v=semana$/)
  const header = page.getByRole('banner')
  await header.getByRole('button', { name: 'English' }).click()

  await expect(header.getByRole('link', { name: 'Students' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Week' })).toBeVisible()
  await expect(page).toHaveTitle(/^Calendar/)

  await header.getByRole('link', { name: 'Billing' }).click()
  await expect(page.getByRole('dialog', { name: 'Billing' })).toBeVisible()

  await page.goto('/admin?panel=ajustes&s=cuenta')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings.getByText('Panel language')).toBeVisible()
  await settings.getByRole('button', { name: 'Español' }).click()

  await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeVisible()
  await expect(page).toHaveTitle(/^Calendario/)
})
