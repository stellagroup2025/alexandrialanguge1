import 'server-only'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getLang } from '@/lib/i18n/server'
import { translate } from '@/lib/i18n/core'
import { getActionContext, type AdminContext } from '@/lib/admin/context'
import { dbErrorMessage, redactForLog } from '@/lib/admin/errors'
import { scheduleCalendarSync } from '@/lib/integrations/calendar-sync'

export type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string; code?: string }

/**
 * Envoltorio común de las Server Actions: valida la entrada con Zod, comprueba
 * la sesión y el workspace en el servidor y traduce los errores.
 */
type Failure = { ok: false; error: string; code?: string }

export async function runAction<S extends z.ZodTypeAny, R extends { ok: true } | Failure>(
  schema: S,
  input: unknown,
  fn: (ctx: AdminContext, data: z.infer<S>) => Promise<R>,
): Promise<R | Failure> {
  const r = await runActionInner(schema, input, fn)
  // Errores en el idioma del panel (clave: el texto en español).
  if (!r.ok && r.error) {
    const lang = await getLang()
    if (lang !== 'es') return { ...r, error: translate(lang, r.error) }
  }
  return r
}

async function runActionInner<S extends z.ZodTypeAny, R extends { ok: true } | Failure>(
  schema: S,
  input: unknown,
  fn: (ctx: AdminContext, data: z.infer<S>) => Promise<R>,
): Promise<R | Failure> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue?.message ?? 'Datos no válidos.', code: 'validation' }
  }
  let ctx: AdminContext | null
  try {
    ctx = await getActionContext()
  } catch (e) {
    console.error('[admin action]', redactForLog(e))
    return { ok: false, error: 'No se ha podido conectar con la base de datos. Inténtalo de nuevo en unos segundos.' }
  }
  if (!ctx) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.', code: 'unauthorized' }
  try {
    const result = await fn(ctx, parsed.data)
    if (result.ok) {
      revalidatePath('/admin', 'layout')
      // Si cambió alguna clase, se copia a Google Calendar después de responder.
      scheduleCalendarSync(ctx.workspaceId)
    }
    return result
  } catch (e) {
    const err = e as { message?: string; code?: string }
    console.error('[admin action]', redactForLog(err))
    return { ok: false, error: dbErrorMessage(err) }
  }
}

/** Ajustes de la academia, contactos y equipo: sólo cuenta maestra y gerencia. */
export function managerOnly(ctx: AdminContext): Failure | null {
  return ctx.seesAll ? null : { ok: false, error: 'Esto sólo lo puede cambiar la gerencia de la academia.', code: 'forbidden' }
}

/** Crear perfiles y cambiar roles: sólo la cuenta maestra. */
export function ownerOnly(ctx: AdminContext): Failure | null {
  return ctx.isOwner ? null : { ok: false, error: 'Esto sólo lo puede hacer la cuenta maestra.', code: 'forbidden' }
}

export function fail(error: { message?: string; code?: string } | null): { ok: false; error: string } {
  return { ok: false, error: dbErrorMessage(error) }
}

// Esquemas reutilizables -------------------------------------------------------
export const uuid = z.string().uuid('Identificador no válido')
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida')
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida')
export const cents = z.number().int('Importe no válido').min(0, 'El importe no puede ser negativo').max(10_000_000)
export const duration = z.number().int().min(5, 'Duración mínima 5 min').max(600, 'Duración máxima 600 min')
export const idemKey = z.string().min(8).max(120)
export const reason = z.string().trim().min(3, 'Indica el motivo (mínimo 3 caracteres)').max(500)
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))
export const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\/\S+$/i.test(v), 'El enlace debe empezar por https://')
