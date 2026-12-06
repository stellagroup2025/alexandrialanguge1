import { expect, type Page } from '@playwright/test'

// Credenciales FICTICIAS del seed local (supabase/seed.sql). No existen fuera
// del Supabase local; en otros entornos se pasan por variables de entorno.
export const ADMIN_EMAIL = process.env.E2E_EMAIL ?? 'profe@academia.test'
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD ?? 'profe-local-1234'

// Equipo ficticio del seed: gerente (Ana y Luis) y profesor (Marta).
export const MANAGER = { email: 'gerente@academia.test', password: 'gerente-local-1234' }
export const TEACHER = { email: 'profesor@academia.test', password: 'profesor-local-1234' }

/** Inicia sesión y espera a llegar a `expected` (por defecto, el calendario). */
export async function login(
  page: Page,
  next = '/admin',
  expected: RegExp = /\/admin$/,
  account: { email: string; password: string } = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
) {
  await page.goto(`/admin/login?next=${encodeURIComponent(next)}`)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Contraseña').fill(account.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(expected, { timeout: 30_000 })
}
