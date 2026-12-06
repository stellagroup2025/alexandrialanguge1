import { loadEnvConfig } from '@next/env'

/**
 * Tras `supabase db reset` la API tarda unos segundos en recargar el esquema
 * ("schema cache"). Se espera a que responda para no probar durante ese hueco.
 */
export default async function globalSetup() {
  loadEnvConfig(process.cwd())
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/rest/v1/settings?select=workspace_id&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      })
      // 401 = "sin permiso" para anónimo: el esquema ya está cargado. 503 = aún recargando.
      if (res.status < 500) return
    } catch {
      // la API aún no acepta conexiones
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('La API de Supabase local no responde. ¿Está arrancada (supabase start)?')
}
