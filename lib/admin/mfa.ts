/**
 * Verificación en dos pasos (código de una app tipo Google Authenticator).
 * La base de datos ya exige el segundo paso a quien lo tiene activado; esto
 * decide qué pantalla ver y, si es obligatoria, obliga a activarlo.
 */
export type MfaMode = 'obligatoria' | 'opcional'

/** Por defecto OBLIGATORIA. `ADMIN_MFA=opcional` sólo para desarrollo y pruebas. */
export function mfaMode(env: Record<string, string | undefined> = process.env): MfaMode {
  return env.ADMIN_MFA === 'opcional' ? 'opcional' : 'obligatoria'
}

export type MfaGate = 'ok' | 'verificar' | 'activar'

export function mfaGate(p: { currentLevel: string | null; hasVerifiedFactor: boolean; mode: MfaMode }): MfaGate {
  if (p.hasVerifiedFactor) return p.currentLevel === 'aal2' ? 'ok' : 'verificar'
  return p.mode === 'obligatoria' ? 'activar' : 'ok'
}

/** Sólo rutas internas del panel (evita redirecciones abiertas). */
export function safeNext(next: string | null | undefined) {
  return next && /^\/admin(?:[/?]|$)/.test(next) && !next.startsWith('/admin/verificar') ? next : '/admin'
}
