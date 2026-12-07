'use server'

import { z } from 'zod'
import { getI18n } from '@/lib/i18n/server'
import { disconnectCalendar, markCalendarDirty, syncCalendar } from '@/lib/integrations/calendar-sync'
import { REMINDER_OPTIONS } from '@/lib/integrations/calendar-options'
import { integrationErrorMessage } from '@/lib/integrations/service'
import { createAdminClient } from '@/lib/supabase/admin'
import { runAction } from './shared'

/**
 * Google Calendar: cada persona gestiona SU conexión (la de nadie más). Las
 * tablas de conexión sólo las escribe el servidor.
 */

export async function disconnectCalendarAction() {
  return runAction(z.object({}), {}, async (ctx) => {
    try {
      await disconnectCalendar(ctx.workspaceId, ctx.userId)
      return { ok: true }
    } catch (e) {
      const { t } = await getI18n()
      return { ok: false, error: integrationErrorMessage(e, t) }
    }
  })
}

const minutes = z
  .number()
  .int()
  .nullable()
  .refine((m) => (REMINDER_OPTIONS as readonly (number | null)[]).includes(m), 'Aviso no válido')

export async function setCalendarReminderAction(input: { minutes: number | null }) {
  return runAction(z.object({ minutes }), input, async (ctx, d) => {
    const { data, error } = await createAdminClient()
      .from('calendar_connections')
      .update({ reminder_min: d.minutes })
      .eq('workspace_id', ctx.workspaceId)
      .eq('user_id', ctx.userId)
      .select('user_id')
    if (error) throw error
    if (!data?.length) return { ok: false, error: 'Primero conecta tu Google Calendar.' }
    // Cambia el aviso de todas las clases ya copiadas.
    await markCalendarDirty(ctx.workspaceId)
    return { ok: true }
  })
}

/** Copia ahora lo pendiente (y espera a terminar, como mucho unos segundos). */
export async function syncCalendarNowAction() {
  return runAction(z.object({}), {}, async (ctx) => {
    try {
      const r = await syncCalendar(ctx.workspaceId, { force: true, budgetMs: 25_000 })
      if (!r.ran) return { ok: false, error: 'Ya se está copiando. Prueba otra vez en un minuto.' }
      return { ok: true, complete: r.complete, created: r.created, deleted: r.deleted, failed: r.failed }
    } catch (e) {
      const { t } = await getI18n()
      return { ok: false, error: integrationErrorMessage(e, t) }
    }
  })
}
