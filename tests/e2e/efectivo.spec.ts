import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado. Teléfono y nombre ficticios.
test('efectivo: resumen mensual para quien recoge el efectivo', async ({ page, context }) => {
  await context.route('https://web.whatsapp.com/**', (r) => r.fulfill({ body: 'WhatsApp Web' }))

  // 1. Ajustes: quién recoge el efectivo.
  await login(page, '/admin?panel=ajustes', /panel=ajustes$/)
  await page.getByRole('dialog', { name: 'Ajustes' }).getByRole('tab', { name: 'Efectivo' }).click()
  const form = page.getByRole('dialog', { name: 'Ajustes' }).getByRole('form', { name: 'Quién recoge el efectivo' })
  await form.getByLabel('Quién lo recoge').fill('Rosa Prueba')
  await form.getByLabel('Teléfono (WhatsApp)').fill('600 000 000')
  await form.getByRole('button', { name: 'Guardar' }).click()
  // Tras guardar se ve el dato guardado, con Editar.
  const saved = page.getByRole('dialog', { name: 'Ajustes' }).getByRole('group', { name: 'Quién recoge el efectivo' })
  await expect(saved.getByRole('status')).toHaveText(/Guardado/)
  await expect(saved.getByText('Rosa Prueba')).toBeVisible()
  await expect(saved.getByText('WhatsApp +34 600 00 00 00')).toBeVisible()
  await expect(saved.getByRole('button', { name: 'Editar' })).toBeVisible()

  // 2. Ana pasa a pagar en efectivo y deja una clase pendiente de cobro.
  await page.goto('/admin?panel=cobros')
  const cobros = page.getByRole('dialog', { name: 'Cobros' })
  await cobros.getByText('Cómo paga cada alumno').click()
  const ana = cobros.getByRole('listitem', { name: 'Cómo paga Ana Ejemplo' })
  await ana.getByLabel('Paga por').selectOption({ label: 'Efectivo' })
  await expect(ana.getByRole('status')).toHaveText(/Guardado/)

  await page.goto('/admin?panel=pendientes')
  const pending = page.getByRole('dialog', { name: 'Clases sin finalizar' })
  await pending.getByRole('article', { name: /Clase de Ana .* a las 18:00/ }).first().getByRole('button', { name: 'Finalizar' }).click()
  const finish = page.getByRole('dialog', { name: 'Finalizar clase' })
  await finish.getByRole('radio', { name: 'Pendiente de cobro' }).check()
  await finish.getByRole('button', { name: 'Confirmar' }).click()
  await expect(finish).toBeHidden()

  // 3. Cobros: el resumen para Rosa con lo que debe Ana.
  await page.goto('/admin?panel=cobros&efectivo=1')
  const sheet = page.getByRole('dialog', { name: 'Resumen de efectivo para Rosa Prueba' })
  const text = sheet.getByLabel('Mensaje (puedes editarlo)')
  await expect(text).toHaveValue(/^Hola Rosa Prueba! Resumen del efectivo de .+:\n\nAna Ejemplo: \d+,\d\d\s€\n· Clase \d\d\/\d\d\/\d{4} 18:00: 20,00\s€/)
  await expect(text).toHaveValue(/Total a recibir: \d+,\d\d\s€/)
  const link = sheet.getByRole('link', { name: 'Abrir en WhatsApp Web' })
  await expect(link).toHaveAttribute('href', /^https:\/\/web\.whatsapp\.com\/send\?phone=34600000000&text=/)
  const popup = context.waitForEvent('page')
  await link.click()
  await (await popup).close()
  await sheet.getByRole('button', { name: 'Ya lo he enviado' }).click()
  await expect(sheet.getByRole('button', { name: 'Enviado' })).toBeDisabled()
})
