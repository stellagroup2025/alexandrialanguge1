#!/usr/bin/env node
/**
 * Crea la cuenta de administración del panel y su espacio de trabajo.
 * El registro público está desactivado: ésta es la única forma de crear acceso.
 *
 * Uso (en tu equipo, nunca en el navegador):
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *     node scripts/create-admin.mjs profe@ejemplo.com "Alexandria Language" "Nombre de la profe"
 *
 * La clave secreta (service_role) y la contraseña se piden por teclado sin
 * mostrarse, para que no queden en el historial de la terminal. También se puede
 * pasar la clave en SUPABASE_SERVICE_ROLE_KEY. Es idempotente: si el usuario ya existe sólo
 * se asegura de que tenga espacio de trabajo.
 */
import { createClient } from '@supabase/supabase-js'
import { createInterface } from 'node:readline'

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const [email, workspaceName = 'Alexandria Language', teacherName = ''] = process.argv.slice(2)

if (!url || !email) {
  console.error('Faltan datos. Uso: SUPABASE_URL=... node scripts/create-admin.mjs <email> [nombre del espacio] [nombre de la profe]')
  process.exit(1)
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s)
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  (await askHidden('Clave secreta de Supabase (Settings → API Keys → service_role / secret): ')).trim()
if (!serviceKey) {
  console.error('Falta la clave secreta de Supabase.')
  process.exit(1)
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

async function findUserByEmail(target) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const found = data.users.find((u) => u.email?.toLowerCase() === target.toLowerCase())
    if (found) return found
    if (data.users.length < 200) return null
  }
  return null
}

let user = await findUserByEmail(email)
if (user) {
  console.log(`El usuario ${email} ya existe; se mantiene su contraseña.`)
} else {
  const password = await askHidden('Contraseña (mínimo 10 caracteres): ')
  if (password.length < 10) {
    console.error('La contraseña debe tener al menos 10 caracteres.')
    process.exit(1)
  }
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) {
    console.error('No se pudo crear el usuario:', error.message)
    process.exit(1)
  }
  user = data.user
  console.log(`Usuario creado: ${email}`)
}

const { data: workspaceId, error } = await supabase.rpc('bootstrap_workspace', {
  p_user: user.id,
  p_name: workspaceName,
  p_teacher_name: teacherName,
})
if (error) {
  console.error('No se pudo crear el espacio de trabajo:', error.message)
  process.exit(1)
}
console.log(`Espacio de trabajo listo (${workspaceId}). Ya puedes entrar en /admin/login.`)
