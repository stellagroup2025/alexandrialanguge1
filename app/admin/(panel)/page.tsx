import type { Metadata } from 'next'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/context'
import {
  addDays,
  addMonths,
  dayRangeUtc,
  formatDateTime,
  formatDayLong,
  isIsoDate,
  localRangeUtc,
  startOfMonth,
  todayIso,
  zonedParts,
} from '@/lib/admin/dates'
import { formatCents } from '@/lib/admin/money'
import { ensureSeriesHorizon, loadAdminData, loadLessons, loadPackageRemaining, loadTimeOff } from '@/lib/admin/queries'
import { AdminDataProvider } from '@/components/admin/admin-data'
import { DayNav } from '@/components/admin/day-nav'
import { LessonCard } from '@/components/admin/lesson-card'
import { NewLessonButton } from '@/components/admin/new-lesson-button'
import { EmptyState, Kpi, Notice, PageHeader, Section } from '@/components/admin/ui'

export const metadata: Metadata = { title: 'Hoy' }

type Summary = { received_cents: number }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const ctx = await requireAdmin()
  const tz = ctx.timezone
  const today = todayIso(tz)
  const { d } = await searchParams
  const day = isIsoDate(d) ? d : today
  const dayRange = dayRangeUtc(day, tz)
  const monthRange = localRangeUtc(startOfMonth(today), addMonths(startOfMonth(today), 1), tz)
  const todayRange = dayRangeUtc(today, tz)

  await ensureSeriesHorizon(ctx)

  const [adminData, lessons, todaySum, monthSum, balances, upcoming, stale, tomorrowLessons, timeOff, monthlyStudents] =
    await Promise.all([
      loadAdminData(ctx),
      loadLessons(ctx, dayRange.from, dayRange.to, { includeCancelled: true }),
      ctx.supabase.rpc('financial_summary', { p_workspace_id: ctx.workspaceId, p_from: todayRange.from, p_to: todayRange.to }),
      ctx.supabase.rpc('financial_summary', { p_workspace_id: ctx.workspaceId, p_from: monthRange.from, p_to: monthRange.to }),
      ctx.supabase.from('student_balances').select('student_id, open_cents, overdue_cents').eq('workspace_id', ctx.workspaceId),
      ctx.supabase
        .from('lessons')
        .select('id, starts_at, students(first_name, last_name)')
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'scheduled')
        .gte('starts_at', new Date().toISOString())
        .order('starts_at')
        .limit(1),
      ctx.supabase
        .from('lessons')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'scheduled')
        .lt('ends_at', new Date().toISOString())
        .gte('starts_at', dayRangeUtc(addDays(today, -30), tz).from),
      ctx.supabase
        .from('lessons')
        .select('id, confirmation_status')
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'scheduled')
        .gte('starts_at', dayRangeUtc(addDays(today, 1), tz).from)
        .lt('starts_at', dayRangeUtc(addDays(today, 1), tz).to),
      loadTimeOff(ctx, day, day),
      ctx.supabase
        .from('students')
        .select('id, first_name, billing_mode')
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'active')
        .in('billing_mode', ['monthly_fixed', 'package']),
    ])

  const receivedToday = (todaySum.data as Summary | null)?.received_cents ?? 0
  const receivedMonth = (monthSum.data as Summary | null)?.received_cents ?? 0
  const pending = (balances.data ?? []).reduce((acc, b) => acc + Math.max(0, b.open_cents ?? 0), 0)
  const overdueStudents = (balances.data ?? []).filter((b) => (b.overdue_cents ?? 0) > 0).length
  const active = lessons.filter((l) => l.status !== 'cancelled')
  const done = active.filter((l) => l.status === 'completed').length
  const next = upcoming.data?.[0]
  const nextId = next?.id
  const staleCount = stale.count ?? 0
  const unconfirmedTomorrow = (tomorrowLessons.data ?? []).filter((l) => l.confirmation_status !== 'confirmed').length

  // Bonos a punto de agotarse
  const packageStudents = (monthlyStudents.data ?? []).filter((s) => s.billing_mode === 'package')
  const remaining = await loadPackageRemaining(ctx, packageStudents.map((s) => s.id))
  const lowPackages = packageStudents.filter((s) => (remaining.get(s.id) ?? 0) <= ctx.settings.low_package_threshold)

  // Mensualidades del mes sin generar
  const monthlyIds = (monthlyStudents.data ?? []).filter((s) => s.billing_mode === 'monthly_fixed').map((s) => s.id)
  let missingMonthly = 0
  if (monthlyIds.length) {
    const { count } = await ctx.supabase
      .from('charges')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', ctx.workspaceId)
      .eq('kind', 'monthly_fee')
      .eq('period_month', startOfMonth(today))
      .is('voided_at', null)
    missingMonthly = Math.max(0, monthlyIds.length - (count ?? 0))
  }

  const isToday = day === today

  return (
    <AdminDataProvider value={adminData}>
      <PageHeader
        title={isToday ? 'Hoy' : 'Agenda del día'}
        subtitle={<span className='inline-block first-letter:uppercase'>{formatDayLong(day)}</span>}
        actions={<NewLessonButton date={day} />}
      />

      {next && (
        <p className='mb-3 text-sm'>
          <span className='text-muted-foreground'>Próxima clase: </span>
          <Link href={`/admin?d=${zonedParts(next.starts_at, tz).date}`} className='font-medium hover:underline'>
            {next.students?.first_name} {next.students?.last_name} · {formatDateTime(next.starts_at, tz)}
          </Link>
        </p>
      )}

      <div className='mb-4'>
        <DayNav basePath='/admin' prev={addDays(day, -1)} next={addDays(day, 1)} today={today} current={day} />
      </div>

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3'>
        <Kpi label='Clases del día' value={`${done}/${active.length}`} hint={`${active.length - done} pendientes`} />
        <Kpi label='Cobrado hoy' value={formatCents(receivedToday)} tone={receivedToday > 0 ? 'success' : undefined} />
        <Kpi label='Cobrado este mes' value={formatCents(receivedMonth)} />
        <Kpi
          label='Pendiente de cobro'
          value={formatCents(pending)}
          tone={pending > 0 ? 'warning' : undefined}
          hint={overdueStudents ? `${overdueStudents} alumno(s) con deuda vencida` : undefined}
        />
      </div>

      {(staleCount > 0 || unconfirmedTomorrow > 0 || lowPackages.length > 0 || missingMonthly > 0 || timeOff.length > 0) && (
        <Section title='Avisos'>
          <div className='space-y-2'>
            {timeOff.map((t) => (
              <Notice key={t.id} tone='info'>
                Día no laborable: {t.reason}.
              </Notice>
            ))}
            {staleCount > 0 && (
              <Notice>
                {staleCount} clase(s) de los últimos 30 días siguen sin finalizar.{' '}
                <Link className='underline font-medium' href='/admin/agenda?v=pendientes'>
                  Revisarlas
                </Link>
              </Notice>
            )}
            {unconfirmedTomorrow > 0 && (
              <Notice tone='info'>
                {unconfirmedTomorrow} clase(s) de mañana sin confirmar.{' '}
                <Link className='underline font-medium' href={`/admin?d=${addDays(today, 1)}`}>
                  Ver mañana
                </Link>
              </Notice>
            )}
            {lowPackages.length > 0 && (
              <Notice>
                Bono casi agotado:{' '}
                {lowPackages.map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && ', '}
                    <Link className='underline' href={`/admin/alumnos/${s.id}`}>
                      {s.first_name} ({remaining.get(s.id) ?? 0})
                    </Link>
                  </span>
                ))}
              </Notice>
            )}
            {missingMonthly > 0 && (
              <Notice>
                Faltan {missingMonthly} mensualidad(es) de este mes por generar.{' '}
                <Link className='underline font-medium' href='/admin/cobros'>
                  Ir a cobros
                </Link>
              </Notice>
            )}
          </div>
        </Section>
      )}

      <Section title={isToday ? 'Agenda de hoy' : 'Agenda del día'}>
        {lessons.length === 0 ? (
          <EmptyState>No hay clases este día.</EmptyState>
        ) : (
          <div className='space-y-2'>
            {lessons.map((l) => (
              <LessonCard key={l.id} lesson={l} highlight={l.id === nextId} />
            ))}
          </div>
        )}
      </Section>
    </AdminDataProvider>
  )
}
