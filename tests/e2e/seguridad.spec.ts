import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { loadEnvConfig } from '@next/env'
import { login } from './helpers'
import { freshTotp } from './totp'

/**
 * Verificación en dos pasos y borrado de datos personales, contra el Supabase
 * local. Usa la SEGUNDA cuenta ficticia del seed (otra@academia.test) para la
 * verificación, así no afecta al resto de pruebas. En local ADMIN_MFA=opcional.
 */
loadEnvConfig(process.cwd())
const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const OTRA = { email: 'otra@academia.test', password: 'otra-local-1234' }

test.skip(!SERVICE, 'Falta SUPABASE_SERVICE_ROLE_KEY (local) en .env.local')

const admin = () => createClient(URL_SB, SERVICE!, { auth: { persistSession: false, autoRefreshToken: false } })

async function removeFactors(email: string) {
  const db = admin()
  const { data } = await db.auth.admin.listUsers()
  const user = data.users.find((u) => u.email === email)
  if (!user) return
  const { data: f } = await db.auth.admin.mfa.listFactors({ userId: user.id })
  for (const factor of f?.factors ?? []) await db.auth.admin.mfa.deleteFactor({ userId: user.id, id: factor.id })
}

async function passwordLogin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(OTRA.email)
  await page.getByLabel('Contraseña').fill(OTRA.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

test('verificación en dos pasos: alta con QR, código al entrar y la base de datos la exige', async ({ page, browser }) => {
  // Cada código nuevo exige esperar al siguiente intervalo de 30 s.
  test.setTimeout(150_000)
  await removeFactors(OTRA.email)
  try {
    // Alta desde Ajustes
    await passwordLogin(page)
    await expect(page).toHaveURL(/\/admin$/)
    await page.goto('/admin?panel=ajustes&s=cuenta')
    await expect(page.getByText('Desactivada')).toBeVisible()
    await page.getByRole('link', { name: 'Activar', exact: true }).click()
    await expect(page.getByRole('img', { name: /Código QR/ })).toBeVisible()
    await page.getByText('¿No puedes escanearlo?').click()
    const secret = (await page.getByTestId('mfa-secret').innerText()).trim()
    let used = await freshTotp(secret, null)
    await page.getByLabel('Código de 6 cifras').fill(used.code)
    await page.getByRole('button', { name: 'Activar' }).click()
    await expect(page).toHaveURL(/\/admin\?panel=ajustes&s=cuenta$/)
    await expect(page.getByText('Activada', { exact: true })).toBeVisible()

    // Con sólo la contraseña, la API no devuelve nada (aunque se salte el panel).
    const api = createClient(URL_SB, ANON, { auth: { persistSession: false, autoRefreshToken: false } })
    await api.auth.signInWithPassword(OTRA)
    const aal1 = await api.from('students').select('id')
    expect(aal1.data ?? []).toHaveLength(0)
    const { data: factors } = await api.auth.mfa.listFactors()
    used = await freshTotp(secret, used.step)
    const verified = await api.auth.mfa.challengeAndVerify({ factorId: factors!.totp[0].id, code: used.code })
    expect(verified.error).toBeNull()
    const aal2 = await api.from('students').select('id')
    expect(aal2.data ?? []).toHaveLength(1)

    // Al volver a entrar se pide el código; uno incorrecto no sirve.
    const other = await browser.newPage()
    await passwordLogin(other)
    await expect(other).toHaveURL(/\/admin\/verificar/)
    await other.goto('/admin?panel=cobros')
    await expect(other).toHaveURL(/\/admin\/verificar\?next=%2Fadmin%3Fpanel%3Dcobros/)
    await other.getByLabel('Código de 6 cifras').fill('000000')
    await other.getByRole('button', { name: 'Entrar' }).click()
    await expect(other.getByText('Código incorrecto o caducado')).toBeVisible()
    used = await freshTotp(secret, used.step)
    await other.getByLabel('Código de 6 cifras').fill(used.code)
    await other.getByRole('button', { name: 'Entrar' }).click()
    await expect(other).toHaveURL(/\/admin\?panel=cobros$/)
    await other.close()
  } finally {
    await removeFactors(OTRA.email)
  }
})

test('borrar los datos personales de un alumno archivado', async ({ page }) => {
  const db = admin()
  const { data: ws } = await db.from('students').select('workspace_id').eq('first_name', 'Ana').single()
  const { data: s } = await db
    .from('students')
    .insert({
      workspace_id: ws!.workspace_id,
      first_name: 'Borrame',
      last_name: 'Prueba',
      phone: '+34600000555',
      email: 'borrame@example.test',
      private_notes: 'Nota privada de prueba',
      billing_mode: 'per_lesson',
      status: 'archived',
      archived_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  await db.from('message_logs').insert({ workspace_id: ws!.workspace_id, student_id: s!.id, body: 'Hola Borrame' })

  await login(page, `/admin?alumno=${s!.id}`, /\/admin\?alumno=/)
  const sheet = page.getByRole('dialog', { name: 'Borrame Prueba' })
  await sheet.getByRole('button', { name: 'Más acciones' }).first().click()
  await page.getByRole('menuitem', { name: 'Borrar datos personales' }).click()
  const confirm = page.getByRole('dialog', { name: 'Borrar datos personales' })
  const go = confirm.getByRole('button', { name: 'Borrar para siempre' })
  await expect(go).toBeDisabled()
  await confirm.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR')
  await go.click()
  await expect(page.getByText('Datos personales borrados').first()).toBeVisible()

  const { data: after } = await db.from('students').select('first_name, phone, email, private_notes, erased_at').eq('id', s!.id).single()
  expect(after).toMatchObject({ first_name: 'Alumno', phone: null, email: null, private_notes: null })
  expect(after!.erased_at).not.toBeNull()
  const { count } = await db.from('message_logs').select('id', { count: 'exact', head: true }).eq('student_id', s!.id)
  expect(count).toBe(0)
  const { data: history } = await db.from('audit_logs').select('data').eq('entity_id', s!.id)
  expect(history!.length).toBeGreaterThan(0)
  expect(JSON.stringify(history)).not.toMatch(/Borrame|600000555|borrame@|Nota privada/)
})
