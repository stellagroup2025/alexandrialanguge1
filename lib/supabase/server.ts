import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from './database.types'
import { getSupabaseEnv } from './env'

/** Cliente de Supabase con la sesión de la usuaria (respeta RLS). */
export async function createClient() {
  const env = getSupabaseEnv()
  if (!env) throw new Error('Supabase no está configurado (faltan variables de entorno).')
  const cookieStore = await cookies()
  return createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Llamado desde un Server Component: el middleware ya refresca la sesión.
        }
      },
    },
  })
}
