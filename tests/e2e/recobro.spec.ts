import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado: Ana tiene siempre clases de 18:00 sin finalizar (20 €), las de la semana pasada.
test('recobro: quien debe sale en Cobros y se le reclama con el detalle de lo pendiente', async ({ page, context }) => {
  // WhatsApp no se abre de verdad en la prueba.
  await context.route('https://web.whatsapp.com/**', (r) => r.fulfill({ body: 'WhatsApp Web' }))

  await login(page, '/admin?panel=pendientes', /panel=pendientes$/)
  const pending = page.getByRole('dialog', { name: 'Clases sin finalizar' })
  await pending.getByRole('article', { name: /Clase de Ana .* a las 18:00/ }).first().getByRole('button', { name: 'Finalizar' }).click()
  const finish = page.getByRole('dialog', { name: 'Finalizar clase' })
  await finish.getByRole('radio', { name: 'Pendiente de cobro' }).check()
  await finish.getByRole('button', { name: 'Confirmar' }).click()
  await expect(finish).toBeHidden()

  await page.goto('/admin?panel=cobros')
  const cobros = page.getByRole('dialog', { name: 'Cobros' })
  const ana = cobros.getByRole('listitem').filter({ hasText: 'Ana Ejemplo' }).filter({ hasText: /reclam/i })
  await expect(ana.getByText('Sin reclamar')).toBeVisible()

  await cobros.getByRole('button', { name: /^Reclamar a todos \(\d+\)$/ }).click()
  const run = page.getByRole('dialog', { name: /^Reclamar pagos · 1 de \d+$/ })
  await expect(run.getByText(/Ana Ejemplo · debe/)).toBeVisible()
  await expect(run.getByLabel('Mensaje (puedes editarlo)')).toHaveValue(
    // Otras pruebas pueden dejarle más clases pendientes: basta con que salga el detalle.
    /^Hola Ana! Te recuerdo que tienes pendiente \d+,\d\d\s€:\n(· Clase \d\d\/\d\d\/\d{4} \d\d:\d\d: 20,00\s€\n)+Puedes pagarlo/,
  )
  const popup = context.waitForEvent('page')
  await run.getByRole('link', { name: 'Abrir en WhatsApp Web' }).click()
  await (await popup).close()
  await run.getByRole('button', { name: 'Ya lo he enviado' }).click()
  await expect(run.getByRole('button', { name: 'Enviado' })).toBeDisabled()
  await page.keyboard.press('Escape')

  await expect(ana.getByText('Reclamado hoy')).toBeVisible()
})
