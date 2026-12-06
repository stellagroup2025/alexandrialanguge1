'use server'

import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getSupabaseEnv } from '@/lib/supabase/env'
import { normalizePhone } from '@/lib/admin/whatsapp'
import { redactForLog } from '@/lib/admin/errors'

type Field = 'nombre' | 'email' | 'telefono' | 'mensaje'
export type ContactResult = { ok: true } | { ok: false; error: string; field?: Field }

const schema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(160, 'El nombre es demasiado largo'),
  email: z.string().trim().min(1, 'El email es obligatorio').max(254).email('El email no es válido'),
  telefono: z.string().trim().min(1, 'El teléfono es obligatorio').max(40, 'El teléfono no es válido'),
  mensaje: z.string().trim().min(1, 'El mensaje es obligatorio').max(4000, 'El mensaje es demasiado largo (máx. 4000 caracteres)'),
  // Trampas para bots: campo oculto que una persona deja vacío y tiempo mínimo rellenando.
  empresa: z.string().max(200).optional(),
  startedAt: z.number().int().optional(),
})

const DB_ERRORS: Record<string, { error: string; field?: Field }> = {
  invalid_name: { error: 'El nombre es obligatorio', field: 'nombre' },
  invalid_email: { error: 'El email no es válido', field: 'email' },
  invalid_phone: { error: 'El teléfono no es válido', field: 'telefono' },
  invalid_message: { error: 'El mensaje no es válido', field: 'mensaje' },
  rate_limited: { error: 'Has enviado varios mensajes seguidos. Inténtalo más tarde o escríbenos por WhatsApp.' },
}
const GENERIC = 'No se ha podido enviar el mensaje. Inténtalo de nuevo o escríbenos por WhatsApp o email.'

/**
 * Formulario de /contacto: guarda el mensaje en la tabla leads del panel.
 * Usa la clave pública y una función que sólo permite insertar (con límites).
 */
export async function submitContactAction(input: unknown): Promise<ContactResult> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path[0]
    return {
      ok: false,
      error: issue?.message ?? GENERIC,
      field: field === 'nombre' || field === 'email' || field === 'telefono' || field === 'mensaje' ? field : undefined,
    }
  }
  const d = parsed.data
  // A los bots se les dice que ha ido bien, pero no se guarda nada.
  if (d.empresa || (d.startedAt && Date.now() - d.startedAt < 2000)) return { ok: true }

  const phone = normalizePhone(d.telefono, '34')
  if (!phone) return { ok: false, error: 'El teléfono no es válido. Ejemplo: +34 655 555 555', field: 'telefono' }

  const env = getSupabaseEnv()
  if (!env) {
    console.error('[contacto] Supabase no está configurado: el mensaje no se ha guardado')
    return { ok: false, error: GENERIC }
  }

  // La IP no se guarda: sólo un resumen que cambia cada día, para limitar envíos.
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || ''
  const day = Math.floor(Date.now() / 86_400_000) // día UTC: el resumen cambia cada día
  const ipHash = ip
    ? createHash('sha256').update(`${process.env.CONTACT_IP_SALT ?? 'alexandria'}|${day}|${ip}`).digest('hex')
    : null

  const supabase = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await supabase.rpc('submit_contact', {
    p_name: d.nombre,
    p_email: d.email,
    p_phone: phone,
    p_message: d.mensaje,
    p_ip_hash: ipHash ?? undefined,
  })
  if (error) {
    const known = Object.entries(DB_ERRORS).find(([k]) => error.message.includes(k))
    if (known) return { ok: false, ...known[1] }
    console.error('[contacto]', redactForLog(error))
    return { ok: false, error: GENERIC }
  }
  return { ok: true }
}
