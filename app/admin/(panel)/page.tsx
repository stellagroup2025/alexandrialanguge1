import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle, CalendarClock, CalendarDays, Euro, Inbox, Package, Video, Wallet } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/context'
import { addDays, addMonths, dayRangeUtc, isIsoDate, localRangeUtc, startOfMonth, startOfWeek, todayIso } from '@/lib/admin/dates'
import { formatCents } from '@/lib/admin/money'
import { calendarHref, panelHref, studentHref } from '@/lib/admin/panel-href'
import { cashSummaryDue } from '@/lib/admin/cash-summary'
import { ensureSeriesHorizon, loadAdminData, loadLessons, loadPackageRemaining, loadTimeOff } from '@/lib/admin/queries'
import { AdminDataProvider } from '@/components/admin/admin-data'
import { Calendar, type CalendarView } from '@/components/admin/calendar'
import { BillingPanel } from '@/components/admin/panels/billing-panel'
import { ImportPanel } from '@/components/admin/panels/import-panel'
import { LeadsPanel } from '@/components/admin/panels/leads-panel'
import { PendingPanel } from '@/components/admin/panels/pending-panel'
import { SettingsPanel } from '@/components/admin/panels/settings-panel'
import { StudentPanel } from '@/components/admin/panels/student-panel'
import { StudentsPanel } from '@/components/admin/panels/students-panel'
import { AttendanceSync } from '@/components/admin/video-settings'
import { TeacherFilter } from '@/components/admin/teacher-filter'
import { StudentFilter } from '@/components/admin/student-filter'
import { PROVIDER_LABEL } from '@/lib/integrations/config'
import { scheduleCalendarSync } from '@/lib/integrations/calendar-sync'
import { cn } from '@/lib/utils'
import { getI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n()
  return { title: t('Calendario') }
}

type Sp = Record<string, string | undefined>

/**
 * Pantalla única del panel: el calendario. Todo lo demás (alumno, alumnos,
 * cobros, ajustes, pendientes, contactos) se abre como panel encima, según la URL.
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const ctx = await requireAdmin()
  const { t } = await getI18n()
  const tz = ctx.timezone
  const today = todayIso(tz)
  const sp = await searchParams
  const view: CalendarView = sp.v === 'dia' || sp.v === 'semana' || sp.v === 'mes' ? sp.v : 'auto'
  const day = isIsoDate(sp.d) ? sp.d : today

  const from = view === 'mes' ? startOfWeek(startOfMonth(day)) : startOfWeek(day)
  const to = view === 'mes' ? addDays(startOfWeek(addDays(addMonths(startOfMonth(day), 1), -1)), 7) : addDays(from, 7)

  await ensureSeriesHorizon(ctx, to > addDays(today, 84) ? to : undefined)
  const adminData = await loadAdminData(ctx)
  // Filtro por profesor (sólo cuenta maestra y gerencia; si hay más de una persona dando clases).
  const prof = adminData.teachers.some((t) => t.id === sp.prof) ? sp.prof! : null
  // Filtro por alumnos (?al=id,id): sólo los que esta persona puede ver.
  const visibleIds = new Set(adminData.students.map((s) => s.id))
  const al = [...new Set((sp.al ?? '').split(','))].filter((id) => visibleIds.has(id))
  const range = localRangeUtc(from, to, tz)
  const nowIso = new Date().toISOString()
  const tomorrow = dayRangeUtc(addDays(today, 1), tz)
  const monthRange = localRangeUtc(startOfMonth(today), addMonths(startOfMonth(today), 1), tz)

  const [lessons, timeOff, stale, balances, monthSum, tomorrowLessons, billingStudents, videoConns, newLeads, myCalendar] = await Promise.all([
    loadLessons(ctx, range.from, range.to, { includeCancelled: true, teacherId: prof ?? undefined, studentIds: al }),
    loadTimeOff(ctx, from, addDays(to, -1)),
    ctx.supabase
      .from('lessons')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', ctx.workspaceId)
      .eq('status', 'scheduled')
      .lt('ends_at', nowIso)
      .gte('starts_at', dayRangeUtc(addDays(today, -60), tz).from),
    ctx.supabase.from('student_balances').select('student_id, open_cents, overdue_cents').eq('workspace_id', ctx.workspaceId),
    ctx.supabase.rpc('financial_summary', { p_workspace_id: ctx.workspaceId, p_from: monthRange.from, p_to: monthRange.to }),
    ctx.supabase
      .from('lessons')
      .select('id, confirmation_status')
      .eq('workspace_id', ctx.workspaceId)
      .eq('status', 'scheduled')
      .gte('starts_at', tomorrow.from)
      .lt('starts_at', tomorrow.to),
    ctx.supabase.from('students').select('id, first_name, billing_mode').eq('workspace_id', ctx.workspaceId).eq('status', 'active').in('billing_mode', ['monthly_fixed', 'package']),
    ctx.supabase.from('video_connections').select('provider, last_error').eq('workspace_id', ctx.workspaceId),
    ctx.supabase.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId).eq('status', 'new'),
    ctx.supabase.from('calendar_connections').select('last_error').eq('workspace_id', ctx.workspaceId).eq('user_id', ctx.userId).maybeSingle(),
  ])
  // Copia a Google Calendar lo pendiente (p. ej. las clases nuevas de los horarios fijos), después de responder.
  scheduleCalendarSync(ctx.workspaceId)

  // Avisos: sólo lo que pide acción. Cada uno abre su panel.
  const staleCount = stale.count ?? 0
  const pending = (balances.data ?? []).reduce((a, b) => a + Math.max(0, b.open_cents ?? 0), 0)
  const overdue = (balances.data ?? []).some((b) => (b.overdue_cents ?? 0) > 0)
  const receivedMonth = (monthSum.data as { received_cents?: number } | null)?.received_cents ?? 0
  const unconfirmedTomorrow = (tomorrowLessons.data ?? []).filter((l) => l.confirmation_status !== 'confirmed').length
  const packageStudents = (billingStudents.data ?? []).filter((s) => s.billing_mode === 'package')
  const remaining = await loadPackageRemaining(ctx, packageStudents.map((s) => s.id))
  const lowPackages = packageStudents.filter((s) => (remaining.get(s.id) ?? 0) <= ctx.settings.low_package_threshold)
  const monthlyIds = (billingStudents.data ?? []).filter((s) => s.billing_mode === 'monthly_fixed').map((s) => s.id)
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

  // Reconectar es cosa de la gerencia (Ajustes); a los profesores no se les avisa.
  const videoErrors = ctx.seesAll ? (videoConns.data ?? []).filter((c) => c.last_error) : []
  const meetConnected = (videoConns.data ?? []).some((c) => c.provider === 'google_meet' && !c.last_error)

  let panel: React.ReactNode = null
  if (sp.alumno) panel = <StudentPanel ctx={ctx} id={sp.alumno} />
  else if (sp.panel === 'alumnos') panel = <StudentsPanel ctx={ctx} sp={sp} />
  else if (sp.panel === 'cobros') panel = <BillingPanel ctx={ctx} sp={sp} />
  else if (sp.panel === 'ajustes') panel = <SettingsPanel ctx={ctx} flash={{ video: sp.video, msg: sp.video_msg }} section={sp.s} />
  else if (sp.panel === 'pendientes') panel = <PendingPanel ctx={ctx} />
  else if (sp.panel === 'contactos' && ctx.seesAll) panel = <LeadsPanel ctx={ctx} sp={sp} />
  else if (sp.panel === 'importar') panel = <ImportPanel />

  const newLeadsCount = newLeads.count ?? 0
  const cashDue =
    ctx.seesAll && !!ctx.settings.cash_collector_phone && cashSummaryDue(today, ctx.settings.cash_summary_sent_on)

  return (
    <AdminDataProvider value={adminData}>
      {/* Ordenador: columna izquierda (crear, mini mes, filtros y avisos) y el calendario a la derecha. */}
      <div className='lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6'>
      <div
        className='mb-3 flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 lg:col-start-1 lg:row-start-2 lg:mx-0 lg:mt-5 lg:flex-col lg:items-stretch lg:overflow-visible lg:px-0 lg:[&>*]:whitespace-normal lg:[&>*]:rounded-xl'
        aria-label={t('Avisos')}
      >
        {adminData.teachers.length > 1 && <TeacherFilter teachers={adminData.teachers} current={prof} />}
        {adminData.students.length > 1 && <StudentFilter students={adminData.students} selected={al} />}
        {newLeadsCount > 0 && (
          <Chip href={panelHref(sp, 'contactos')} tone='info' icon={Inbox}>
            {newLeadsCount > 1
              ? t('{n} contactos nuevos de la web', { n: newLeadsCount })
              : t('{n} contacto nuevo de la web', { n: newLeadsCount })}
          </Chip>
        )}
        {staleCount > 0 && (
          <Chip href={panelHref(sp, 'pendientes')} tone='warning' icon={AlertTriangle}>
            {t('{n} sin finalizar', { n: staleCount })}
          </Chip>
        )}
        <Chip href={panelHref(sp, 'cobros')} tone={pending > 0 ? (overdue ? 'danger' : 'warning') : 'neutral'} icon={Wallet}>
          {pending > 0 ? t('Te deben {amount}', { amount: formatCents(pending) }) : t('Nadie te debe')}
        </Chip>
        <Chip href={panelHref(sp, 'cobros')} tone='success' icon={Euro}>
          {t('Cobrado este mes {amount}', { amount: formatCents(receivedMonth) })}
        </Chip>
        {cashDue && (
          <Chip href={panelHref(sp, 'cobros', { efectivo: '1' })} tone='warning' icon={Wallet}>
            {t('Enviar resumen de efectivo a {name}', { name: ctx.settings.cash_collector_name ?? '' })}
          </Chip>
        )}
        {missingMonthly > 0 && (
          <Chip href={panelHref(sp, 'cobros')} tone='warning' icon={Euro}>
            {missingMonthly > 1
              ? t('{n} mensualidades por generar', { n: missingMonthly })
              : t('{n} mensualidad por generar', { n: missingMonthly })}
          </Chip>
        )}
        {unconfirmedTomorrow > 0 && (
          <Chip href={calendarHref(sp, { v: 'dia', d: addDays(today, 1) })} tone='info' icon={CalendarClock}>
            {t('Mañana: {n} sin confirmar', { n: unconfirmedTomorrow })}
          </Chip>
        )}
        {videoErrors.map((c) => (
          <Chip key={c.provider} href={panelHref(sp, 'ajustes', { s: 'video' })} tone='danger' icon={Video}>
            {t('{provider}: necesita reconectar', { provider: PROVIDER_LABEL[c.provider] })}
          </Chip>
        ))}
        {myCalendar.data?.last_error && (
          <Chip href={panelHref(sp, 'ajustes', { s: 'calendario' })} tone='danger' icon={CalendarDays}>
            {t('Google Calendar: necesita reconectar')}
          </Chip>
        )}
        {lowPackages.map((s) => (
          <Chip key={s.id} href={studentHref(sp, s.id)} tone='warning' icon={Package}>
            {t('Bono de {name}: {n}', { name: s.first_name, n: remaining.get(s.id) ?? 0 })}
          </Chip>
        ))}
      </div>

      <Calendar view={view} day={day} today={today} lessons={lessons} timeOff={timeOff} />
      </div>
      {meetConnected && <AttendanceSync />}

      {panel}
    </AdminDataProvider>
  )
}

const CHIP_TONE = {
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-red-50 text-red-800 border-red-200',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
  neutral: 'bg-white text-muted-foreground',
} as const

function Chip({
  href,
  tone,
  icon: Icon,
  children,
}: {
  href: string
  tone: keyof typeof CHIP_TONE
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap hover:shadow-sm', CHIP_TONE[tone])}
    >
      <Icon className='h-4 w-4' aria-hidden />
      {children}
    </Link>
  )
}
