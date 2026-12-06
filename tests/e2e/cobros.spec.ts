import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Requiere el seed recién cargado: Luis tiene mensualidad fija (120 €) y clases futuras a 0 €.
test('cobros: cambiar cómo paga un alumno desde la lista, sin abrir su ficha', async ({ page }) => {
  await login(page, '/admin?panel=cobros', /panel=cobros$/)
  const cobros = page.getByRole('dialog', { name: 'Cobros' })
  // Plegado por defecto: se abre al tocarlo.
  const luisRow = cobros.getByRole('listitem', { name: 'Cómo paga Luis Prueba' })
  await expect(luisRow).toBeHidden()
  await cobros.getByText('Cómo paga cada alumno').click()
  const luis = cobros.getByRole('listitem', { name: 'Cómo paga Luis Prueba' })
  await expect(luis.getByLabel('Mensualidad', { exact: true })).toHaveValue('120')

  // Pasa a pagar cada clase: se guarda solo y sus próximas clases toman la tarifa.
  await luis.getByLabel('Modalidad').selectOption({ label: 'Paga cada clase' })
  await expect(luis.getByRole('status')).toHaveText(/Guardado · \d+ clase\(s\) próximas a/)
  const price = luis.getByLabel('Tarifa por clase')
  await price.fill('30')
  await price.blur()
  await expect(luis.getByRole('status')).toHaveText(/Guardado · \d+ clase\(s\) próximas a 30,00\s€/)
  await luis.getByLabel('Paga por').selectOption({ label: 'Efectivo' })
  await expect(luis.getByRole('status')).toHaveText(/^\s*Guardado$/)

  // Al volver a abrir Cobros sigue como se guardó la última vez.
  await page.reload()
  await page.getByRole('dialog', { name: 'Cobros' }).getByText('Cómo paga cada alumno').click()
  const again = page.getByRole('dialog', { name: 'Cobros' }).getByRole('listitem', { name: 'Cómo paga Luis Prueba' })
  await expect(again.getByLabel('Modalidad')).toHaveValue('per_lesson')
  await expect(again.getByLabel('Paga por')).toHaveValue('cash')
  await expect(again.getByLabel('Tarifa por clase')).toHaveValue('30')
})
