import 'server-only'
import type { AdminContext } from './context'
import { addDays, todayIso } from './dates'
import { dbErrorMessage } from './errors'

export type SaveLessonResult =
  | { ok: true; created?: number; overlaps?: { name: string; time: string }[] }
  | { ok: false; error: string; code?: string }

function fail(error: { message?: string; code?: string } | null) {
  return { ok: false as const, error: dbErrorMessage(error) }
}

/** Crea una serie recurrente, materializa sus clases y avisa de solapes. */
export async function createSeries(
  ctx: AdminContext,
  s: {
    studentId: string
    freq: 'weekly' | 'biweekly' | 'custom'
    intervalWeeks: number
    weekdays: number[]
    time: string
    startsOn: string
    until: string | null
    durationMin: number
    priceCents: number
    lessonType: string
    /** Serie de una clase en grupo. */
    groupId?: string | null
  },
  opts: { checkOverlaps?: boolean } = {},
): Promise<SaveLessonResult & { ruleId?: string }> {
  const interval = s.freq === 'weekly' ? 1 : s.freq === 'biweekly' ? 2 : s.intervalWeeks
  const { data: rule, error } = await ctx.supabase
    .from('recurrence_rules')
    .insert({
      workspace_id: ctx.workspaceId,
      student_id: s.studentId,
      freq: s.freq,
      interval_weeks: interval,
      weekdays: [...new Set(s.weekdays)].sort(),
      local_time: s.time,
      timezone: ctx.timezone,
      duration_min: s.durationMin,
      price_cents: s.priceCents,
      lesson_type: s.lessonType,
      starts_on: s.startsOn,
      until: s.until,
      group_id: s.groupId ?? null,
    })
    .select('id')
    .single()
  if (error || !rule) return fail(error)

  const horizon = addDays(todayIso(ctx.timezone), 84)
  const { data: created, error: e2 } = await ctx.supabase.rpc('generate_series_lessons', {
    p_rule_id: rule.id,
    p_until: horizon > s.startsOn ? horizon : addDays(s.startsOn, 84),
  })
  if (e2) return fail(e2)

  if (opts.checkOverlaps === false) return { ok: true, created: created ?? 0, ruleId: rule.id }

  // Aviso de solapes en las clases generadas.
  const { data: mine } = await ctx.supabase.from('lessons').select('id, starts_at, ends_at').eq('series_id', rule.id)
  const overlaps: { name: string; time: string }[] = []
  for (const l of (mine ?? []).slice(0, 30)) {
    const { data: o } = await ctx.supabase
      .from('lessons')
      .select('id, starts_at, students(first_name)')
      .eq('workspace_id', ctx.workspaceId)
      .in('status', ['scheduled', 'completed'])
      .or(`series_id.is.null,series_id.neq.${rule.id}`)
      .lt('starts_at', l.ends_at)
      .gt('ends_at', l.starts_at)
      .limit(1)
    if (o?.length) overlaps.push({ name: o[0].students?.first_name ?? '', time: o[0].starts_at })
  }
  return { ok: true, created: created ?? 0, overlaps, ruleId: rule.id }
}

