import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

/**
 * Verificación en dos pasos (código de una app tipo Google Authenticator).
 * La base de datos ya exige el segundo paso a quien lo tiene activado; esto
 * decide qué pantalla ver y, si es obligatoria, obliga a activarlo.
 *
 * Obligatoria sólo para la cuenta maestra (rol `owner`). El resto de cuentas
 * (profesoras, rol `admin`) entran con contraseña y pueden activarla si quieren.
 */
export type MfaMode = 'obligatoria' | 'opcional'

/** Por defecto OBLIGATORIA. `ADMIN_MFA=opcional` sólo para desarrollo y pruebas. */
export function mfaMode(env: Record<string, string | undefined> = process.env): MfaMode {
  return env.ADMIN_MFA === 'opcional' ? 'opcional' : 'obligatoria'
}

/** ¿Debe esta cuenta tener activada la verificación? */
export function mfaRequired(p: { mode: MfaMode; isOwner: boolean }) {
  return p.mode === 'obligatoria' && p.isOwner
}

/** Si no se puede comprobar el rol, se exige (ante la duda, más seguro). */
export async function loadMfaRequired(supabase: SupabaseClient<Database>, userId: string, mode: MfaMode = mfaMode()) {
  if (mode === 'opcional') return false
  const { data, error } = await supabase.from('workspace_members').select('role').eq('user_id', userId).eq('role', 'owner').limit(1)
  return mfaRequired({ mode, isOwner: Boolean(error) || (data?.length ?? 0) > 0 })
}

export type MfaGate = 'ok' | 'verificar' | 'activar'

export function mfaGate(p: { currentLevel: string | null; hasVerifiedFactor: boolean; required: boolean }): MfaGate {
  if (p.hasVerifiedFactor) return p.currentLevel === 'aal2' ? 'ok' : 'verificar'
  return p.required ? 'activar' : 'ok'
}

/** Sólo rutas internas del panel (evita redirecciones abiertas). */
export function safeNext(next: string | null | undefined) {
  return next && /^\/admin(?:[/?]|$)/.test(next) && !next.startsWith('/admin/verificar') ? next : '/admin'
}
