import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TZ } from './dates'
import type { Tables } from '@/lib/supabase/database.types'

export type AdminContext = {
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  email: string | null
  workspaceId: string
  workspaceName: string
  timezone: string
  settings: Tables<'settings'>
}

async function loadContext(): Promise<AdminContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: member } = await supabase
    .from('workspace_members')
    .select('workspace_id, workspaces(name, timezone)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()
  if (!member) return null

  const { data: settings } = await supabase
    .from('settings')
    .select('*')
    .eq('workspace_id', member.workspace_id)
    .single()
  if (!settings) return null

  return {
    supabase,
    userId: user.id,
    email: user.email ?? null,
    workspaceId: member.workspace_id,
    workspaceName: member.workspaces?.name ?? '',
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
