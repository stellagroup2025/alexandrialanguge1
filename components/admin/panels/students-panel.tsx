import Link from 'next/link'
import { CalendarArrowDown, Inbox } from 'lucide-react'
import type { AdminContext } from '@/lib/admin/context'
import { panelHref } from '@/lib/admin/panel-href'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { StudentsList } from '@/components/admin/students-list'
import { getI18n } from '@/lib/i18n/server'

/** Lista de alumnos con buscador, en un panel encima del calendario. */
export async function StudentsPanel({ ctx, sp }: { ctx: AdminContext; sp: Record<string, string | undefined> }) {
  const { t } = await getI18n()
  const { data: students } = await ctx.supabase
    .from('students')
    .select('id, first_name, last_name, phone, level, billing_mode, status, color')
    .eq('workspace_id', ctx.workspaceId)
    .order('first_name')
  const ids = (students ?? []).map((s) => s.id)
  const [balances, nextLessons] = await Promise.all([
    ids.length
      ? ctx.supabase.from('student_balances').select('student_id, balance_cents, overdue_cents').in('student_id', ids)
      : Promise.resolve({ data: [] as { student_id: string; balance_cents: number; overdue_cents: number }[] }),
    ids.length
      ? ctx.supabase
          .from('lessons')
          .select('student_id, starts_at')
          .in('student_id', ids)
          .eq('status', 'scheduled')
          .gte('starts_at', new Date().toISOString())
          .order('starts_at')
          .limit(1000)
      : Promise.resolve({ data: [] as { student_id: string; starts_at: string }[] }),
  ])
  const bal = new Map((balances.data ?? []).map((b) => [b.student_id as string, b]))
  const nextBy = new Map<string, string>()
  for (const l of nextLessons.data ?? []) if (!nextBy.has(l.student_id)) nextBy.set(l.student_id, l.starts_at)

  const rows = (students ?? []).map((s) => ({
    ...s,
    balance_cents: bal.get(s.id)?.balance_cents ?? 0,
    overdue_cents: bal.get(s.id)?.overdue_cents ?? 0,
    next_at: nextBy.get(s.id) ?? null,
  }))

  return (
    <PanelSheet
      size='xl'
      title='Alumnos'
      description={
        <span className='flex flex-wrap gap-x-4 gap-y-1'>
          {ctx.seesAll && (
            <Link href={panelHref(sp, 'contactos')} scroll={false} className='inline-flex items-center gap-1 text-sky-700 underline underline-offset-2'>
              <Inbox className='h-4 w-4' aria-hidden /> {t('Contactos de la web')}
            </Link>
          )}
          <Link href={panelHref(sp, 'importar')} scroll={false} className='inline-flex items-center gap-1 text-sky-700 underline underline-offset-2'>
            <CalendarArrowDown className='h-4 w-4' aria-hidden /> {t('Importar de Google Calendar')}
          </Link>
        </span>
      }
    >
      <StudentsList
        rows={rows}
        timezone={ctx.timezone}
        defaults={{ priceCents: ctx.settings.default_price_cents, durationMin: ctx.settings.default_duration_min }}
      />
    </PanelSheet>
  )
}
