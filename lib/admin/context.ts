import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TZ } from './dates'
import type { Tables } from '@/lib/supabase/database.types'
import { seesAll, toRole, type Role } from './roles'

export type AdminContext = {
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  email: string | null
  workspaceId: string
  workspaceName: string
  /** Cuenta maestra, gerente o profesor/a (ver lib/admin/roles.ts). */
  role: Role
  /** Cuenta maestra o gerente: ve a todos los alumnos y gestiona la academia. */
  seesAll: boolean
  isOwner: boolean
  timezone: string
  settings: Tables<'settings'>
}

export class DatabaseUnavailableError extends Error {
  constructor(detail: string) {
    super(`No se ha podido conectar con la base de datos (${detail}).`)
  }
}

async function loadContext(): Promise<AdminContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: member, error: memberError } = await supabase
    .from('workspace_members')
    .select('workspace_id, role, disabled_at, workspaces(name, timezone)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()
  // Un fallo de la base de datos NO es "sin acceso": se lanza para mostrar el
  // error (si no, panel y login se redirigirían el uno al otro sin fin).
  if (memberError) throw new DatabaseUnavailableError(memberError.message)
  if (!member) return null
  // Acceso quitado por la cuenta maestra o la gerencia.
  const role = toRole(member.role)
  if (member.disabled_at || !role) return null

  const { data: settings, error: settingsError } = await supabase
    .from('settings')
    .select('*')
    .eq('workspace_id', member.workspace_id)
    .maybeSingle()
  if (settingsError) throw new DatabaseUnavailableError(settingsError.message)
  if (!settings) return null

  return {
    supabase,
    userId: user.id,
    email: user.email ?? null,
    workspaceId: member.workspace_id,
    workspaceName: member.workspaces?.name ?? '',
    role,
    seesAll: seesAll(role),
    isOwner: role === 'owner',
    timezone: member.workspaces?.timezone ?? DEFAULT_TZ,
    settings,
  }
}

/** Para páginas: sin sesión o sin workspace redirige al login. */
export const requireAdmin = cache(async (): Promise<AdminContext> => {
  const ctx = await loadContext()
  if (!ctx) redirect('/admin/login?error=sin_acceso')
  return ctx
})

/** Para Server Actions: devuelve null si no hay autorización. */
export async function getActionContext(): Promise<AdminContext | null> {
  return loadContext()
}
