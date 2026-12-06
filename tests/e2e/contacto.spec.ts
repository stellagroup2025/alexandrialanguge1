import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { loadEnvConfig } from '@next/env'
import { login } from './helpers'

/**
 * Formulario de /contacto → panel. Datos ficticios. Al terminar se borran los
 * contactos y el alumno creados (con la clave local de servicio) para que las
 * pruebas se puedan repetir sin chocar con el límite de envíos por conexión.
 */
loadEnvConfig(process.cwd())
const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY

test.skip(!SERVICE, 'Falta SUPABASE_SERVICE_ROLE_KEY (local) en .env.local')

const admin = () => createClient(URL_SB, SERVICE!, { auth: { persistSession: false, autoRefreshToken: false } })

async function fillContact(page: Page, email: string, message: string) {
  await page.goto('/contacto')
  await page.getByPlaceholder('Tu nombre completo').fill('Lucía Formulario')
  await page.getByPlaceholder('tu@email.com').fill(email)
  await page.getByPlaceholder('+34 655 555 555').fill('655 555 123')
  await page.getByPlaceholder('Cuéntanos qué necesitas').fill(message)
  // Una persona tarda más de 2 s en rellenarlo; más rápido se trata como bot.
  await page.waitForTimeout(2100)
}

test('un mensaje de la web llega al panel y se da de alta como alumno', async ({ page }) => {
  const db = admin()
  const email = 'lucia.formulario@example.test'
  try {
    await fillContact(page, email, 'Hola, quiero preparar el B2 este curso.')
    // Aviso de privacidad junto al botón, con el email para ejercer los derechos.
    const notice = page.locator('#aviso-privacidad')
    await expect(notice).toContainText('Usaremos tus datos solo para responder a tu mensaje')
    await expect(notice.getByRole('link', { name: 'contacto@alexandrialanguage.com' })).toHaveAttribute('href', 'mailto:contacto@alexandrialanguage.com')
    await expect(page.getByRole('button', { name: 'Enviar mensaje' })).toHaveAttribute('aria-describedby', 'aviso-privacidad')
    await page.getByRole('button', { name: 'Enviar mensaje' }).click()
    await expect(page.getByText('¡Mensaje enviado!')).toBeVisible()

    const { data: lead } = await db.from('leads').select('name, email, phone, status, ip_hash').eq('email', email).single()
    expect(lead).toMatchObject({ name: 'Lucía Formulario', phone: '+34655555123', status: 'new' })
    // La IP no se guarda tal cual: sólo un resumen (sha256) para limitar envíos.
    expect(lead!.ip_hash).toMatch(/^[0-9a-f]{64}$/)

    await login(page)
    await page.getByRole('link', { name: '1 contacto nuevo de la web' }).click()
    const sheet = page.getByRole('dialog', { name: 'Contactos de la web' })
    const card = sheet.getByRole('article', { name: 'Contacto de Lucía Formulario' })
    await expect(card.getByText('Hola, quiero preparar el B2 este curso.')).toBeVisible()
    await expect(card.getByText('Nuevo', { exact: true })).toBeVisible()
    await expect(card.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/34655555123\?text=/)

    await card.getByRole('button', { name: 'Marcar contactado' }).click()
    await expect(card.getByText('Contactado', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: /contacto nuevo/ })).toHaveCount(0)

    await card.getByRole('button', { name: 'Dar de alta como alumno' }).click()
    const form = page.getByRole('dialog', { name: 'Nuevo alumno' })
    await expect(form.getByLabel('Nombre *')).toHaveValue('Lucía')
    await expect(form.getByLabel('Apellidos')).toHaveValue('Formulario')
    await form.getByRole('button', { name: 'Crear alumno' }).click()
    await expect(page).toHaveURL(/\/admin\?alumno=/)
    await expect(page.getByRole('dialog', { name: 'Lucía Formulario' })).toBeVisible()

    const { data: linked } = await db.from('leads').select('status, student_id').eq('email', email).single()
    expect(linked!.status).toBe('converted')
    const { data: student } = await db.from('students').select('lead_id, phone').eq('id', linked!.student_id!).single()
    expect(student!.phone).toBe('+34655555123')
    expect(student!.lead_id).not.toBeNull()
  } finally {
    const { data: rows } = await db.from('leads').select('student_id').eq('email', email)
    await db.from('leads').delete().eq('email', email)
    for (const r of rows ?? []) if (r.student_id) await db.from('students').delete().eq('id', r.student_id)
  }
})

test('los envíos de bots (campo oculto relleno) no se guardan', async ({ page }) => {
  const db = admin()
  const email = 'bot.formulario@example.test'
  try {
    await fillContact(page, email, 'Compra seguidores baratos')
    await page.locator('#empresa').evaluate((el: HTMLInputElement) => (el.value = 'Spam S.L.'))
    await page.getByRole('button', { name: 'Enviar mensaje' }).click()
    await expect(page.getByText('¡Mensaje enviado!')).toBeVisible()
    const { count } = await db.from('leads').select('id', { count: 'exact', head: true }).eq('email', email)
    expect(count).toBe(0)
  } finally {
    await db.from('leads').delete().eq('email', email)
  }
})
