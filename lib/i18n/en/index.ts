/**
 * Traducciones al inglés, por zonas del panel. Clave: el texto en español tal
 * cual aparece en el código (con {variables}).
 */
import { billing } from './billing'
import { calendar } from './calendar'
import { common } from './common'
import { dialogs } from './dialogs'
import { server } from './server'
import { settings } from './settings'
import { students } from './students'

export const EN: Record<string, string> = {
  ...common,
  ...calendar,
  ...dialogs,
  ...billing,
  ...students,
  ...settings,
  ...server,
}
