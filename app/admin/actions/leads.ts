'use server'

import { z } from 'zod'
import { fail, managerOnly, runAction, uuid } from './shared'

/**
 * Contactos que llegan desde el formulario de la web (/contacto).
 * RLS ya limita a la academia de la usuaria; además se filtra por workspace.
 */

const statusSchema = z.object({
  id: uuid,
  status: z.enum(['new', 'contacted', 'archived']),
})

export async function setLeadStatusAction(input: z.input<typeof statusSchema>) {
  return runAction(statusSchema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { data, error } = await ctx.supabase
      .from('leads')
      .update({ status: d.status })
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
      .select('id')
    if (error) return fail(error)
    if (!data?.length) return { ok: false as const, error: 'Ese contacto ya no existe.' }
    return { ok: true as const }
  })
}

const linkSchema = z.object({ id: uuid, studentId: uuid })

/** Tras dar de alta al alumno desde un contacto: los enlaza y marca el contacto como alumno. */
export async function linkLeadToStudentAction(input: z.input<typeof linkSchema>) {
  return runAction(linkSchema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { error: e1, data } = await ctx.supabase
      .from('leads')
      .update({ status: 'converted', student_id: d.studentId })
      .eq('id', d.id)
      .eq('workspace_id', ctx.workspaceId)
      .select('id')
    if (e1) return fail(e1)
    if (!data?.length) return { ok: false as const, error: 'Ese contacto ya no existe.' }
    const { error: e2 } = await ctx.supabase
      .from('students')
      .update({ lead_id: d.id })
      .eq('id', d.studentId)
      .eq('workspace_id', ctx.workspaceId)
    if (e2) return fail(e2)
    return { ok: true as const }
  })
}

const deleteSchema = z.object({ id: uuid })

/** Borra el contacto y sus datos (por ejemplo, si la persona lo pide o es spam). */
export async function deleteLeadAction(input: z.input<typeof deleteSchema>) {
  return runAction(deleteSchema, input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    const { data, error } = await ctx.supabase.from('leads').delete().eq('id', d.id).eq('workspace_id', ctx.workspaceId).select('id')
    if (error) return fail(error)
    if (!data?.length) return { ok: false as const, error: 'Ese contacto ya no existe.' }
    return { ok: true as const }
  })
}
