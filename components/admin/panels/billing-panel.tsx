import Link from 'next/link'
import { ChevronDown, Download } from 'lucide-react'
import type { AdminContext } from '@/lib/admin/context'
import { BILLING_MODE_LABEL, PAYMENT_METHOD_LABEL, studentName, type PaymentMethod } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, dayRangeUtc, formatDateNumeric, formatMonthYear, formatDateTime, localRangeUtc, startOfMonth, todayIso } from '@/lib/admin/dates'
import { lessonsSummary, sortBillingRows, type StudentBillingState } from '@/lib/admin/student-billing'
import { resolvePeriod } from '@/lib/admin/periods'
import { panelHref, studentHref } from '@/lib/admin/panel-href'
import { BillingSetup, type BillingRow } from '@/components/admin/billing-setup'
import { DebtActions, DunningButton, GenerateMonthlyButton, type Debtor } from '@/components/admin/billing-widgets'
import { loadDunning, loadOpenCharges } from '@/lib/admin/queries'
import { buildCashSummary, cashTotal, summaryMonth } from '@/lib/admin/cash-summary'
import { CashSummaryButton } from '@/components/admin/cash-collector'
import { reminderAge } from '@/lib/admin/dunning'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { VoidButton } from '@/components/admin/void-button'
import { EmptyState, Kpi, Section } from '@/components/admin/ui'
import { Button } from '@/components/ui/button'
import { getI18n } from '@/lib/i18n/server'
import type { T } from '@/lib/i18n/core'
import { cn } from '@/lib/utils'

type Summary = {
  received_cents: number
  refunded_cents: number
  lessons_completed: number
  minutes_taught: number
  expected_cents: number
  by_method: Record<string, number>
  by_student: { student_id: string; name: string; total: number }[]
}

const PERIODS = [
  { key: 'semana', label: 'Esta semana' },
  { key: 'mes', label: 'Este mes' },
  { key: 'mes-anterior', label: 'Mes anterior' },
] as const

type Sp = Record<string, string | undefined>

/** Dinero: quién debe, lo cobrado en el periodo, mensualidades y CSV. */
export async function BillingPanel({ ctx, sp }: { ctx: AdminContext; sp: Sp }) {
  const { t, lang } = await getI18n()
  const tz = ctx.timezone
  const today = todayIso(tz)
  const period = resolvePeriod(sp.p ?? 'mes', sp.from, sp.to, today)
  const range = localRangeUtc(period.from, period.to, tz)

  const nowIso = new Date().toISOString()
  const [summaryRes, balances, payments, monthlyStudents, monthlyCharges, activeStudents, periodLessons, staleLessons] = await Promise.all([
    ctx.supabase.rpc('financial_summary', { p_workspace_id: ctx.workspaceId, p_from: range.from, p_to: range.to }),
    ctx.supabase.from('student_balances').select('student_id, balance_cents, open_cents, overdue_cents, credit_cents').eq('workspace_id', ctx.workspaceId),
    ctx.supabase
      .from('payments')
      .select('id, amount_cents, method, received_at, notes, voided_at, students(id, first_name, last_name)')
      .eq('workspace_id', ctx.workspaceId)
      .gte('received_at', range.from)
      .lt('received_at', range.to)
      .order('received_at', { ascending: false })
      .limit(200),
    ctx.supabase.from('students').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId).eq('status', 'active').eq('billing_mode', 'monthly_fixed'),
    ctx.supabase
      .from('charges')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', ctx.workspaceId)
      .eq('kind', 'monthly_fee')
      .eq('period_month', startOfMonth(today))
      .is('voided_at', null),
    ctx.supabase
      .from('students')
      .select('id, first_name, last_name, phone, email, status, billing_mode, preferred_payment_method, default_price_cents, monthly_fee_cents')
      .eq('workspace_id', ctx.workspaceId)
      .neq('status', 'archived')
      .order('first_name'),
    ctx.supabase
      .from('lessons')
      .select('student_id, status, ends_at')
      .eq('workspace_id', ctx.workspaceId)
      .in('status', ['scheduled', 'completed'])
      .gte('starts_at', range.from)
      .lt('starts_at', range.to)
      .limit(5000),
    // Como el aviso «sin finalizar» del calendario: clases pasadas de los últimos 60 días.
    ctx.supabase
      .from('lessons')
      .select('student_id, price_cents')
      .eq('workspace_id', ctx.workspaceId)
      .eq('status', 'scheduled')
      .lt('ends_at', nowIso)
      .gte('starts_at', dayRangeUtc(addDays(today, -60), tz).from)
      .limit(2000),
  ])
  for (const r of [balances, activeStudents, periodLessons, staleLessons]) if (r.error) throw r.error
  const students = activeStudents.data ?? []
  const billingRows: BillingRow[] = students
    .filter((st) => st.status === 'active')
    .map((st) => ({
      id: st.id,
      name: studentName(st),
      billingMode: st.billing_mode,
      preferredPaymentMethod: st.preferred_payment_method,
      defaultPriceCents: st.default_price_cents,
      monthlyFeeCents: st.monthly_fee_cents,
    }))

  const s = (summaryRes.data ?? {}) as Partial<Summary>
  const balanceBy = new Map((balances.data ?? []).map((b) => [b.student_id as string, b]))
  const debtors = (balances.data ?? []).filter((b) => (b.balance_cents ?? 0) > 0)
  const debtorIds = debtors.map((d) => d.student_id as string)
  const studentById = new Map(students.map((x) => [x.id, x]))
  const dunning = await loadDunning(ctx, debtorIds)
  const debtorList: Debtor[] = debtors
    .sort((a, b) => (b.balance_cents ?? 0) - (a.balance_cents ?? 0))
    .flatMap((d) => {
      const st = studentById.get(d.student_id as string)
      if (!st) return []
      const info = dunning.get(st.id)
      return [{
        student: { id: st.id, first_name: st.first_name, last_name: st.last_name, phone: st.phone, email: st.email },
        balanceCents: d.balance_cents ?? 0,
        detalle: info?.detalle ?? '',
        reminded: reminderAge(info?.lastReminderAt, today, tz, t),
      }]
    })

  // Una fila por alumno: activos y, aunque estén en pausa, los que deben o tienen clases.
  const count = new Map<string, { done: number; upcoming: number; unfinished: number; unfinishedCents: number }>()
  const bump = (id: string) => count.get(id) ?? count.set(id, { done: 0, upcoming: 0, unfinished: 0, unfinishedCents: 0 }).get(id)!
  for (const l of periodLessons.data ?? []) {
    const c = bump(l.student_id as string)
    if (l.status === 'completed') c.done++
    else if (l.ends_at >= nowIso) c.upcoming++
  }
  for (const l of staleLessons.data ?? []) {
    const c = bump(l.student_id as string)
    c.unfinished++
    c.unfinishedCents += l.price_cents ?? 0
  }
  const paidBy = new Map((s.by_student ?? []).map((x) => [x.student_id, x.total]))
  const perStudent = sortBillingRows(
    students
      .filter((st) => st.status === 'active' || (balanceBy.get(st.id)?.balance_cents ?? 0) > 0 || count.has(st.id))
      .map((st) => {
        const b = balanceBy.get(st.id)
        const c = count.get(st.id)
        return {
          id: st.id,
          name: studentName(st),
          student: st,
          balanceCents: Math.max(0, b?.balance_cents ?? 0),
          overdueCents: b?.overdue_cents ?? 0,
          creditCents: b?.credit_cents ?? 0,
          unfinished: c?.unfinished ?? 0,
          unfinishedCents: c?.unfinishedCents ?? 0,
          done: c?.done ?? 0,
          upcoming: c?.upcoming ?? 0,
          paidCents: paidBy.get(st.id) ?? 0,
        }
      }),
  )
  // Efectivo que recoge otra persona: lo que debe cada alumno que paga en efectivo.
  const collector = ctx.seesAll && ctx.settings.cash_collector_name && ctx.settings.cash_collector_phone
    ? { name: ctx.settings.cash_collector_name, phone: ctx.settings.cash_collector_phone }
    : null
  const cashStudents = collector ? students.filter((st) => st.preferred_payment_method === 'cash') : []
  const cashCharges = await loadOpenCharges(ctx, cashStudents.map((st) => st.id))
  const cashList = cashStudents.map((st) => ({ name: studentName(st), charges: cashCharges.get(st.id) ?? [] }))
  const cashMonth = summaryMonth(today)
  const cashText = collector ? buildCashSummary({ collectorName: collector.name, month: cashMonth, students: cashList }) : ''
  const cashOwing = cashList.filter((c) => c.charges.length > 0).length
  const cashUnfinished = cashStudents.reduce((a, st) => a + (count.get(st.id)?.unfinished ?? 0), 0)

  const unfinishedTotal = perStudent.reduce((a, r) => a + r.unfinished, 0)
  const unfinishedCentsTotal = perStudent.reduce((a, r) => a + r.unfinishedCents, 0)
  const totalPending = debtors.reduce((a, d) => a + (d.open_cents ?? 0), 0)
  const totalOverdue = debtors.reduce((a, d) => a + (d.overdue_cents ?? 0), 0)
  const hours = Math.round(((s.minutes_taught ?? 0) / 60) * 10) / 10
  const missingMonthly = Math.max(0, (monthlyStudents.count ?? 0) - (monthlyCharges.count ?? 0))
  const exportHref = `/admin/cobros/exportar?from=${period.from}&to=${addDays(period.to, -1)}`

  return (
    <PanelSheet size='xl' title='Cobros' description={t('Del {from} al {to}', { from: formatDateNumeric(period.from, lang), to: formatDateNumeric(addDays(period.to, -1), lang) })}>
      {/* Periodo a la izquierda y, si hay mensualidades, generarlas a la derecha. */}
      <div className='flex flex-wrap items-start gap-2'>
      <nav aria-label={t('Periodo')} className='flex min-w-0 basis-full flex-wrap gap-1 sm:basis-0 sm:flex-1'>
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={panelHref(sp, 'cobros', { p: p.key })}
            scroll={false}
            aria-current={period.key === p.key ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
              period.key === p.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-white hover:bg-accent',
            )}
          >
            {t(p.label)}
          </Link>
        ))}
        <details className='w-full'>
          <summary className='cursor-pointer text-sm text-primary py-1'>{t('Otras fechas…')}</summary>
          <form action='/admin' className='mt-2 flex flex-wrap items-end gap-2 text-sm'>
            <input type='hidden' name='panel' value='cobros' />
            <input type='hidden' name='p' value='rango' />
            {sp.v && <input type='hidden' name='v' value={sp.v} />}
            {sp.d && <input type='hidden' name='d' value={sp.d} />}
            <label className='flex flex-col gap-1'>
              {t('Desde')}
              <input type='date' name='from' defaultValue={period.from} className='h-10 rounded-md border border-input bg-white px-2' />
            </label>
            <label className='flex flex-col gap-1'>
              {t('Hasta')}
              <input type='date' name='to' defaultValue={addDays(period.to, -1)} className='h-10 rounded-md border border-input bg-white px-2' />
            </label>
            <Button type='submit' variant='outline' className='h-10 rounded-full'>
              {t('Aplicar')}
            </Button>
          </form>
        </details>
      </nav>
      {(monthlyStudents.count ?? 0) > 0 && (
        <div className='grid w-full sm:w-auto'>
          <GenerateMonthlyButton month={startOfMonth(today)} missing={missingMonthly} />
        </div>
      )}
      </div>

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2'>
        <Kpi label='Cobrado' value={formatCents(s.received_cents ?? 0)} tone='success' hint={s.refunded_cents ? t('Devuelto: {amount}', { amount: formatCents(s.refunded_cents) }) : 'En el periodo'} />
        <Kpi label='Te deben (hoy)' value={formatCents(totalPending)} tone={totalOverdue > 0 ? 'danger' : totalPending > 0 ? 'warning' : undefined} hint={totalOverdue ? t('{amount} vencido', { amount: formatCents(totalOverdue) }) : 'Nada vencido'} />
        <Kpi
          label='Sin finalizar'
          value={unfinishedTotal ? (unfinishedTotal === 1 ? t('{n} clase', { n: unfinishedTotal }) : t('{n} clases', { n: unfinishedTotal })) : '0'}
          tone={unfinishedTotal ? 'warning' : undefined}
          hint={unfinishedTotal ? t('{amount} aún sin apuntar', { amount: formatCents(unfinishedCentsTotal) }) : 'Todo apuntado'}
        />
        <Kpi label='Clases realizadas' value={String(s.lessons_completed ?? 0)} hint={t('{hours} h · previsto {amount}', { hours, amount: formatCents(s.expected_cents ?? 0) })} />
      </div>

      {collector && (
        <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white px-4 py-3'>
          <div className='min-w-0 text-sm'>
            <p className='font-medium'>{t('Efectivo que recoge {name}', { name: collector.name })}</p>
            <p className='text-muted-foreground'>
              {cashOwing
                ? (cashOwing === 1
                    ? t('{amount} de {n} alumno · resumen de {month}', { amount: formatCents(cashTotal(cashList)), n: cashOwing, month: formatMonthYear(cashMonth, lang) })
                    : t('{amount} de {n} alumnos · resumen de {month}', { amount: formatCents(cashTotal(cashList)), n: cashOwing, month: formatMonthYear(cashMonth, lang) }))
                : cashStudents.length === 1
                  ? t('Nada pendiente en efectivo · {n} alumno paga en efectivo', { n: cashStudents.length })
                  : t('Nada pendiente en efectivo · {n} alumnos pagan en efectivo', { n: cashStudents.length })}
              {cashUnfinished > 0 && <span className='text-amber-700'> · {t('{n} sin finalizar', { n: cashUnfinished })}</span>}
            </p>
          </div>
          <CashSummaryButton
            collectorName={collector.name}
            collectorPhone={collector.phone}
            text={cashText}
            totalCents={cashTotal(cashList)}
            unfinished={cashUnfinished}
            defaultOpen={sp.efectivo === '1'}
          />
        </div>
      )}

      <Section
        title='Por alumno'
        className='mt-2'
        actions={<DunningButton debtors={debtorList} />}
      >
        {unfinishedTotal > 0 && (
          <p className='mb-2 text-sm text-amber-800'>
            {t('Las clases sin finalizar todavía no cuentan como cobradas ni como deuda.')}{' '}
            <Link href={panelHref(sp, 'pendientes')} scroll={false} className='font-medium underline'>
              {t('Finalizarlas')}
            </Link>
          </p>
        )}
        {perStudent.length === 0 ? (
          <EmptyState>{t('Todavía no hay alumnos.')}</EmptyState>
        ) : (
          <div className='rounded-xl border bg-white'>
            <div
              aria-hidden
              className='hidden md:grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_6.5rem_7.5rem_minmax(0,1.1fr)] gap-3 border-b px-4 py-2 text-xs font-medium text-muted-foreground'
            >
              <span>{t('Alumno')}</span>
              <span>{t('Clases del periodo')}</span>
              <span className='text-right'>{t('Cobrado')}</span>
              <span className='text-right'>{t('Debe hoy')}</span>
              <span>{t('Estado')}</span>
            </div>
            <ul className='divide-y' aria-label={t('Pagos por alumno')}>
              {perStudent.map((r) => {
                const st = r.student
                const info = dunning.get(st.id)
                return (
                  <li
                    key={st.id}
                    className='grid grid-cols-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_6.5rem_7.5rem_minmax(0,1.1fr)] items-center gap-x-3 gap-y-1 px-4 py-2.5'
                  >
                    <Link href={studentHref(sp, st.id)} scroll={false} className='col-span-2 md:col-span-1 min-w-0 hover:underline'>
                      <p className='font-medium truncate'>{r.name}</p>
                      <p className='text-xs text-muted-foreground truncate'>
                        {t(BILLING_MODE_LABEL[st.billing_mode])}
                        {st.preferred_payment_method && ` · ${t(PAYMENT_METHOD_LABEL[st.preferred_payment_method])}`}
                        {st.status !== 'active' && ` · ${t('en pausa')}`}
                      </p>
                    </Link>
                    <div className='col-span-2 md:col-span-1 text-sm'>
                      <p className={cn(r.done + r.upcoming === 0 && 'text-muted-foreground')}>{lessonsSummary(r.done, r.upcoming, t)}</p>
                      {r.unfinished > 0 && (
                        <p className='text-xs text-amber-700'>
                          {t('{n} sin finalizar', { n: r.unfinished })}{r.unfinishedCents ? ` · ${formatCents(r.unfinishedCents)}` : ''}
                        </p>
                      )}
                    </div>
                    <p className='text-sm tabular md:text-right'>
                      <span className='md:hidden text-xs text-muted-foreground'>{t('Cobrado')} </span>
                      <span className={cn(r.paidCents ? 'text-emerald-700 font-medium' : 'text-muted-foreground')}>{formatCents(r.paidCents)}</span>
                    </p>
                    <div className='text-sm tabular text-right'>
                      <p>
                        <span className='md:hidden text-xs text-muted-foreground'>{t('Debe')} </span>
                        <span className={cn(r.overdueCents > 0 ? 'text-red-700 font-semibold' : r.balanceCents > 0 ? 'text-amber-700 font-semibold' : 'text-muted-foreground')}>
                          {formatCents(r.balanceCents)}
                        </span>
                      </p>
                      {r.overdueCents > 0 && <p className='text-xs text-red-700'>{t('{amount} vencido', { amount: formatCents(r.overdueCents) })}</p>}
                      {r.creditCents > 0 && <p className='text-xs text-muted-foreground'>{t('{amount} a su favor', { amount: formatCents(r.creditCents) })}</p>}
                    </div>
                    <div className='col-span-2 md:col-span-1 flex flex-wrap items-center justify-between gap-2'>
                      <div className='min-w-0'>
                        <StateBadge state={r.state} t={t} />
                        {r.balanceCents > 0 && (
                          <p className={cn('mt-0.5 text-xs', info?.lastReminderAt ? 'text-muted-foreground' : 'text-amber-700')}>
                            {reminderAge(info?.lastReminderAt, today, tz, t)}
                            {!st.phone && !st.email && ` · ${t('sin teléfono ni email')}`}
                          </p>
                        )}
                      </div>
                      {r.balanceCents > 0 && <DebtActions student={{ ...st, balance_cents: r.balanceCents }} detalle={info?.detalle} />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Section>

      {billingRows.length > 0 && (
        <details className='group mt-6 rounded-xl border bg-white'>
          <summary className='flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden'>
            <span className='text-base font-semibold'>{t('Cómo paga cada alumno')}</span>
            <span className='flex items-center gap-1 text-sm text-muted-foreground'>
              {billingRows.length === 1 ? t('{n} alumno', { n: billingRows.length }) : t('{n} alumnos', { n: billingRows.length })}
              <ChevronDown className='h-4 w-4 transition-transform group-open:rotate-180' aria-hidden />
            </span>
          </summary>
          <div className='border-t px-3 pb-3 pt-2'>
            <p className='mb-2 px-1 text-xs text-muted-foreground'>
              {t('Se guarda al cambiarlo. Al finalizar una clase ya viene marcada la opción que corresponde a cada alumno.')}
            </p>
            <BillingSetup rows={billingRows} />
          </div>
        </details>
      )}

      <div className='grid gap-x-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'>
      <Section title='Cobrado por método' className='mt-2'>
        {Object.keys(s.by_method ?? {}).length === 0 ? (
          <EmptyState>{t('Sin cobros en el periodo.')}</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {Object.entries(s.by_method ?? {}).map(([m, total]) => (
              <li key={m} className='flex justify-between px-4 py-2.5'>
                <span>{PAYMENT_METHOD_LABEL[m as PaymentMethod] ? t(PAYMENT_METHOD_LABEL[m as PaymentMethod]) : m}</span>
                <span className='tabular font-medium'>{formatCents(total)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title='Pagos del periodo'
        className='mt-2'
        actions={
          <Button asChild variant='outline' size='sm' className='h-9 rounded-full'>
            <a href={exportHref} download>
              <Download aria-hidden /> {t('CSV gestoría')}
            </a>
          </Button>
        }
      >
        {(payments.data ?? []).length === 0 ? (
          <EmptyState>{t('Sin pagos registrados.')}</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {(payments.data ?? []).map((p) => (
              <li key={p.id} className={cn('flex items-center justify-between gap-2 px-4 py-2', p.voided_at && 'opacity-50')}>
                <div className='min-w-0'>
                  <p className='truncate'>
                    {p.students ? studentName(p.students) : '—'} · {t(PAYMENT_METHOD_LABEL[p.method])}
                    {p.voided_at && ` · ${t('ANULADO')}`}
                  </p>
                  <p className='text-xs text-muted-foreground'>{formatDateTime(p.received_at, tz, lang)}</p>
                </div>
                <div className='flex items-center gap-1'>
                  <span className='tabular font-medium'>{formatCents(p.amount_cents)}</span>
                  {!p.voided_at && <VoidButton kind='payment' id={p.id} label={`${formatCents(p.amount_cents)} · ${t(PAYMENT_METHOD_LABEL[p.method])}`} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      </div>

      <p className='text-xs text-muted-foreground'>
        {t('Control interno de cobros. No es un software de facturación homologado ni sustituye las facturas o libros que requiera tu gestoría.')}
      </p>
    </PanelSheet>
  )
}

const STATE_STYLE: Record<StudentBillingState, { label: string; className: string }> = {
  overdue: { label: 'Debe (vencido)', className: 'bg-red-50 text-red-700 border-red-200' },
  owes: { label: 'Debe', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  unfinished: { label: 'Clases sin finalizar', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  ok: { label: 'Al día', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  idle: { label: 'Sin movimiento', className: 'bg-muted text-muted-foreground border-transparent' },
}

function StateBadge({ state, t }: { state: StudentBillingState; t: T }) {
  const st = STATE_STYLE[state]
  return <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', st.className)}>{t(st.label)}</span>
}
