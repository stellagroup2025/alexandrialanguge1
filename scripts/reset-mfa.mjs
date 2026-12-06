#!/usr/bin/env node
/**
 * Quita la verificación en dos pasos de una cuenta (p. ej. si la profesora pierde
 * el móvil). Al volver a entrar, el panel le pedirá activarla de nuevo con un QR.
 * Antes de usarlo, confirma por otra vía (teléfono, en persona) que lo pide ella.
 *
 * Uso (en tu equipo, nunca en el navegador):
 *   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/reset-mfa.mjs profe@ejemplo.com
 *
 * También se puede hacer en Supabase → Authentication → Users → (usuaria) → MFA.
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const [email] = process.argv.slice(2)

if (!url || !serviceKey || !email) {
  console.error('Uso: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/reset-mfa.mjs <email>')
  process.exit(1)
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

let user = null
for (let page = 1; page <= 20 && !user; page++) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
  if (error) {
    console.error('No se han podido leer las cuentas:', error.message)
    process.exit(1)
  }
  user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null
  if (data.users.length < 200) break
}
if (!user) {
  console.error('No existe ninguna cuenta con ese email.')
  process.exit(1)
}

const { data: factors, error } = await supabase.auth.admin.mfa.listFactors({ userId: user.id })
if (error) {
  console.error('No se han podido leer los factores:', error.message)
  process.exit(1)
}
if (!factors.factors.length) {
  console.log('Esa cuenta no tiene la verificación en dos pasos activada.')
  process.exit(0)
}
for (const f of factors.factors) {
  const { error: e } = await supabase.auth.admin.mfa.deleteFactor({ userId: user.id, id: f.id })
  if (e) {
    console.error('No se ha podido quitar un factor:', e.message)
    process.exit(1)
  }
}
console.log(`Verificación quitada (${factors.factors.length} factor/es). Al entrar se le pedirá activarla de nuevo.`)
