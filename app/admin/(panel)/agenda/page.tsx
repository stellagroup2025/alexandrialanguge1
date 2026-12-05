import type { Metadata } from 'next'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/context'
import {
  addDays,
  addMonths,
  formatDayLong,
  formatDayShort,
  formatMonthYear,
  formatTime,
  isIsoDate,
  localRangeUtc,
  startOfMonth,
  startOfWeek,
  todayIso,
  zonedParts,
  WEEKDAYS,
} from '@/lib/admin/dates'
import { lessonStatusState } from '@/lib/admin/lesson-logic'
import { ensureSeriesHorizon, loadAdminData, loadLessons, loadTimeOff, type LessonView } from '@/lib/admin/queries'
import { AdminDataProvider } from '@/components/admin/admin-data'
import { DayNav } from '@/components/admin/day-nav'
import { LessonCard } from '@/components/admin/lesson-card'
import { NewLessonButton } from '@/components/admin/new-lesson-button'
import { EmptyState, PageHeader, StatusPill } from '@/components/admin/ui'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Agenda' }

const VIEWS = [
  { key: 'dia', label: 'Día' },
  { key: 'semana', label: 'Semana' },
  { key: 'mes', label: 'Mes' },
  { key: 'lista', label: 'Agenda' },
  { key: 'pendientes', label: 'Sin finalizar' },
] as const
type View = (typeof VIEWS)[number]['key']

function groupByDay(lessons: LessonView[], tz: string) {
  const map = new Map<string, LessonView[]>()
  for (const l of lessons) {
    const d = zonedParts(l.starts_at, tz).date
    map.set(d, [...(map.get(d) ?? []), l])
  }
  return map
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ v?: string; d?: string }> }) {
  const ctx = await requireAdmin()
  const tz = ctx.timezone
  const today = todayIso(tz)
  const sp = await searchParams
  const view: View = (VIEWS.find((v) => v.key === sp.v)?.key ?? 'semana') as View
  const day = isIsoDate(sp.d) ? sp.d : today

  let from: string
  let to: string
  let prev: string
  let next: string
  let heading: string
  switch (view) {
    case 'dia':
      from = day
      to = addDays(day, 1)
      prev = addDays(day, -1)
      next = addDays(day, 1)
      heading = formatDayLong(day)
      break
    case 'mes':
      from = startOfWeek(startOfMonth(day))
      to = addDays(startOfWeek(addDays(addMonths(startOfMonth(day), 1), -1)), 7)
      prev = addMonths(startOfMonth(day), -1)
      next = addMonths(startOfMonth(day), 1)
      heading = formatMonthYear(day)
      break
    case 'lista':
      from = day
      to = addDays(day, 30)
      prev = addDays(day, -30)
      next = addDays(day, 30)
      heading = `Desde el ${formatDayShort(day)} (30 días)`
      break
    case 'pendientes':
      from = addDays(today, -60)
      to = addDays(today, 1)
      prev = today
      next = today
      heading = 'Clases pasadas sin finalizar (últimos 60 días)'
      break
    default:
      from = startOfWeek(day)
      to = addDays(from, 7)
      prev = addDays(from, -7)
      next = addDays(from, 7)
      heading = `Semana del ${formatDayShort(from)} al ${formatDayShort(addDays(from, 6))}`
  }

  await ensureSeriesHorizon(ctx, to > addDays(today, 84) ? to : undefined)
  const range = localRangeUtc(from, to, tz)
  const [adminData, allLessons, timeOff] = await Promise.all([
    loadAdminData(ctx),
    loadLessons(ctx, range.from, range.to, { includeCancelled: view === 'dia' }),
    loadTimeOff(ctx, from, addDays(to, -1)),
  ])
  const nowIso = new Date().toISOString()
  const lessons =
    view === 'pendientes'
      ? allLessons.filter((l) => l.status === 'scheduled' && l.ends_at < nowIso)
      : allLessons
  const byDay = groupByDay(lessons, tz)
  const offOn = (d: string) => timeOff.find((t) => d >= t.starts_on && d <= t.ends_on)

  return (
    <AdminDataProvider value={adminData}>
      <PageHeader
        title='Agenda'
        subtitle={<span className='inline-block first-letter:uppercase'>{heading}</span>}
        actions={<NewLessonButton date={view === 'dia' ? day : undefined} />}
      />

      <nav aria-label='Vista' className='mb-3 flex gap-1 overflow-x-auto rounded-full border bg-white p-1 w-fit max-w-full'>
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={`/admin/agenda?v=${v.key}&d=${day}`}
            aria-current={view === v.key ? 'page' : undefined}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm whitespace-nowrap',
              view === v.key ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {view !== 'pendientes' && (
        <div className='mb-4'>
          <DayNav
            basePath='/admin/agenda'
            extraParams={{ v: view }}
            prev={prev}
            next={next}
            today={today}
            current={day}
            label={view === 'mes' ? 'Este mes' : view === 'semana' ? 'Esta semana' : 'Hoy'}
          />
        </div>
      )}

      {view === 'mes' ? (
        <MonthGrid from={from} to={to} month={day.slice(0, 7)} today={today} byDay={byDay} offOn={offOn} />
      ) : view === 'semana' ? (
        <WeekGrid from={from} today={today} byDay={byDay} offOn={offOn} tz={tz} />
      ) : lessons.length === 0 ? (
        <EmptyState>{view === 'pendientes' ? 'Todo al día: no hay clases pasadas sin finalizar.' : 'No hay clases en este periodo.'}</EmptyState>
      ) : (
        <div className='space-y-5'>
          {[...byDay.entries()].map(([d, ls]) => (
            <section key={d}>
              {view !== 'dia' && (
                <h2 className='mb-2 text-sm font-semibold text-muted-foreground first-letter:uppercase'>
                  {formatDayLong(d)} {d === today && '· hoy'}
                </h2>
              )}
              {offOn(d) && <p className='mb-2 text-sm text-sky-800'>No laborable: {offOn(d)!.reason}</p>}
              <div className='space-y-2'>
                {ls.map((l) => (
                  <LessonCard key={l.id} lesson={l} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </AdminDataProvider>
  )
}

type OffFn = (d: string) => { reason: string } | undefined

function MiniLesson({ l, tz }: { l: LessonView; tz: string }) {
  const st = lessonStatusState(l.status, l.starts_at)
  return (
    <div className='rounded-lg border bg-white px-2 py-1.5 text-xs'>
      <div className='flex items-center justify-between gap-1'>
        <span className='font-semibold tabular'>{formatTime(l.starts_at, tz)}</span>
        <span className='text-muted-foreground'>{l.duration_min}′</span>
      </div>
      <p className='truncate'>{l.student.first_name} {l.student.last_name}</p>
      <StatusPill tone={st.tone} className='mt-1 max-w-full overflow-hidden px-1.5 text-[10px]'>
        {st.label}
      </StatusPill>
    </div>
  )
}

function WeekGrid({
  from,
  today,
  byDay,
  offOn,
  tz,
}: {
  from: string
  today: string
  byDay: Map<string, LessonView[]>
  offOn: OffFn
  tz: string
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  return (
    <div className='grid grid-cols-1 md:grid-cols-7 gap-2'>
      {days.map((d, i) => {
        const ls = byDay.get(d) ?? []
        const off = offOn(d)
        return (
          <Link
            key={d}
            href={`/admin/agenda?v=dia&d=${d}`}
            className={cn(
              'block rounded-xl border p-2 min-h-[64px] md:min-h-[180px] hover:border-primary/50',
              d === today ? 'bg-primary/5 border-primary/40' : 'bg-white/70',
              off && 'bg-sky-50',
            )}
          >
            <p className={cn('text-xs font-semibold mb-1.5', d === today && 'text-primary')}>
              {WEEKDAYS[i].label.slice(0, 3)} {Number(d.slice(8))}
              {off && <span className='ml-1 font-normal text-sky-800'>· {off.reason}</span>}
            </p>
            <div className='space-y-1.5'>
              {ls.length === 0 && <p className='text-xs text-muted-foreground'>—</p>}
              {ls.map((l) => (
                <MiniLesson key={l.id} l={l} tz={tz} />
              ))}
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function MonthGrid({
  from,
  to,
  month,
  today,
  byDay,
  offOn,
}: {
  from: string
  to: string
  month: string
  today: string
  byDay: Map<string, LessonView[]>
  offOn: OffFn
}) {
  const days: string[] = []
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d)
  return (
    <div>
      <div className='grid grid-cols-7 gap-1 mb-1 text-center text-xs font-medium text-muted-foreground'>
        {WEEKDAYS.map((w) => (
          <div key={w.value}>{w.short}</div>
        ))}
      </div>
      <div className='grid grid-cols-7 gap-1'>
        {days.map((d) => {
          const ls = byDay.get(d) ?? []
          const done = ls.filter((l) => l.status === 'completed').length
          const inMonth = d.startsWith(month)
          return (
            <Link
              key={d}
              href={`/admin/agenda?v=dia&d=${d}`}
              aria-label={`${formatDayLong(d)}: ${ls.length} clases`}
              className={cn(
                'rounded-lg border p-1.5 min-h-[56px] sm:min-h-[84px] text-xs hover:border-primary/50',
                inMonth ? 'bg-white' : 'bg-transparent opacity-50',
                d === today && 'border-primary ring-1 ring-primary',
                offOn(d) && 'bg-sky-50',
              )}
            >
              <span className='font-semibold'>{Number(d.slice(8))}</span>
              {ls.length > 0 && (
                <p className='mt-1 tabular'>
                  <span className='sm:hidden'>{ls.length}</span>
                  <span className='hidden sm:inline'>
                    {ls.length} clase{ls.length > 1 ? 's' : ''}
                    {done > 0 && <span className='text-emerald-700'> · {done} ✓</span>}
                  </span>
                </p>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
