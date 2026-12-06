'use server'

import { z } from 'zod'
import { fail, managerOnly, ownerOnly, runAction, uuid } from './shared'

/**
 * Equipo de la academia. La base de datos vuelve a comprobar cada permiso
 * (add_team_member, update_team_member, set_member_access).
 */

const role = z.enum(['manager', 'teacher'])
const displayName = z.string().trim().min(1, 'Pon un nombre').max(80)

/** Da acceso al panel a una cuenta ya creada en Supabase. Sólo la cuenta maestra. */
export async function addTeamMemberAction(input: { email: string; role: 'manager' | 'teacher'; displayName: string }) {
  const schema = z.object({
    email: z.string().trim().toLowerCase().email('Email no válido').max(254),
    role,
    displayName,
  })
  return runAction(schema, input, async (ctx, d) => {
    const denied = ownerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase.rpc('add_team_member', {
      p_workspace_id: ctx.workspaceId,
      p_email: d.email,
      p_role: d.role,
      p_display_name: d.displayName,
    })
    return error ? fail(error) : { ok: true }
  })
}

/** Cambia nombre o rol. Sólo la cuenta maestra. */
export async function updateTeamMemberAction(input: { userId: string; role: 'manager' | 'teacher'; displayName: string }) {
  return runAction(z.object({ userId: uuid, role, displayName }), input, async (ctx, d) => {
    const denied = ownerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase.rpc('update_team_member', {
      p_workspace_id: ctx.workspaceId,
      p_user_id: d.userId,
      p_role: d.role,
      p_display_name: d.displayName,
    })
    return error ? fail(error) : { ok: true }
  })
}

/** Quita o devuelve el acceso. Cuenta maestra: a cualquiera; gerente: a profesores. */
export async function setMemberAccessAction(input: { userId: string; enabled: boolean }) {
  return runAction(z.object({ userId: uuid, enabled: z.boolean() }), input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error } = await ctx.supabase.rpc('set_member_access', {
      p_workspace_id: ctx.workspaceId,
      p_user_id: d.userId,
      p_enabled: d.enabled,
    })
    return error ? fail(error) : { ok: true }
  })
}
