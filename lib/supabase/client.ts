'use client'
import { createBrowserClient } from '@supabase/ssr'
import type { Database } from './database.types'

/** Cliente del navegador: sólo para autenticación (login, cambio de contraseña). */
export function createBrowserSupabase() {
  return createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
}
