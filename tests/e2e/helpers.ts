import { expect, type Page } from '@playwright/test'

// Credenciales FICTICIAS del seed local (supabase/seed.sql). No existen fuera
// del Supabase local; en otros entornos se pasan por variables de entorno.
export const ADMIN_EMAIL = process.env.E2E_EMAIL ?? 'profe@academia.test'
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD ?? 'profe-local-1234'

/** Inicia sesión y espera a llegar a `expected` (por defecto, el calendario). */
export async function login(page: Page, next = '/admin', expected: RegExp = /\/admin$/) {
  await page.goto(`/admin/login?next=${encodeURIComponent(next)}`)
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(expected, { timeout: 30_000 })
}
