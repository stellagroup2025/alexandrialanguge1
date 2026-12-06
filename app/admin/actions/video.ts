'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getActionContext } from '@/lib/admin/context'
import { missingEnv, PROVIDER_LABEL } from '@/lib/integrations/config'
import { createStudentRoom, integrationErrorMessage, syncGoogleAttendance } from '@/lib/integrations/service'
import { deleteConnection } from '@/lib/integrations/store'
import { fail, managerOnly, runAction, uuid } from './shared'

const provider = z.enum(['zoom', 'google_meet'])

export async function createStudentRoomAction(input: { studentId: string; provider: 'zoom' | 'google_meet' }) {
  return runAction(z.object({ studentId: uuid, provider }), input, async (ctx, d) => {
    try {
      await createStudentRoom(ctx, d.studentId, d.provider)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: integrationErrorMessage(e) }
    }
  })
}

/** Quita la sala del alumno (el enlace deja de usarse para la asistencia). */
export async function unlinkStudentRoomAction(input: { studentId: string }) {
  return runAction(z.object({ studentId: uuid }), input, async (ctx, d) => {
    const { error } = await ctx.supabase
      .from('students')
      .update({ meeting_provider: null, meeting_external_id: null, meeting_url: null })
      .eq('workspace_id', ctx.workspaceId)
      .eq('id', d.studentId)
    return error ? fail(error) : { ok: true }
  })
}

export async function disconnectVideoAction(input: { provider: 'zoom' | 'google_meet' }) {
  return runAction(z.object({ provider }), input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    try {
      await deleteConnection(ctx.workspaceId, d.provider)
    } catch (e) {
      return { ok: false, error: integrationErrorMessage(e) }
    }
    if (ctx.settings.auto_meeting_provider === d.provider) {
      await ctx.supabase.from('settings').update({ auto_meeting_provider: null }).eq('workspace_id', ctx.workspaceId)
    }
    return { ok: true }
  })
}

export async function setAutoMeetingProviderAction(input: { provider: 'zoom' | 'google_meet' | null }) {
  return runAction(z.object({ provider: provider.nullable() }), input, async (ctx, d) => {
    const denied = managerOnly(ctx)
    if (denied) return denied
    if (d.provider) {
      const { data } = await ctx.supabase
        .from('video_connections')
        .select('last_error')
        .eq('workspace_id', ctx.workspaceId)
        .eq('provider', d.provider)
        .maybeSingle()
      if (!data || missingEnv(d.provider).length)
        return { ok: false, error: `Primero conecta la cuenta de ${PROVIDER_LABEL[d.provider]}.` }
    }
    const { error } = await ctx.supabase
      .from('settings')
      .update({ auto_meeting_provider: d.provider })
      .eq('workspace_id', ctx.workspaceId)
    return error ? fail(error) : { ok: true }
  })
}

/**
 * Pregunta a Google Meet por las conexiones recientes (como mucho cada 10 min).
 * Sólo refresca la pantalla si ha llegado algo nuevo.
 */
export async function syncAttendanceAction(): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  const ctx = await getActionContext()
  if (!ctx) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  try {
    const r = await syncGoogleAttendance(ctx.workspaceId)
    if (r.added > 0) revalidatePath('/admin', 'layout')
    return { ok: true, changed: r.added > 0 }
  } catch (e) {
    return { ok: false, error: integrationErrorMessage(e) }
  }
}
