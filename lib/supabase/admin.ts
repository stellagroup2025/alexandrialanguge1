import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

/**
 * Cliente con service_role: SALTA RLS. Única excepción a la regla "nada de
 * service_role en la app", y sólo para las integraciones de videollamada y
 * Google Calendar:
 *  - el webhook de Zoom (llega sin sesión de usuaria, firmado por Zoom),
 *  - guardar y leer los tokens cifrados (video_credentials no es legible
 *    desde el cliente ni siquiera para la profesora),
 *  - copiar las clases a Google Calendar (lib/integrations/calendar-sync.ts).
 * Quien lo use debe filtrar SIEMPRE por un workspace_id ya verificado.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en el servidor.')
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
