import Link from 'next/link'
import { ChevronDown, Download } from 'lucide-react'
import type { AdminContext } from '@/lib/admin/context'
import { PAYMENT_METHOD_LABEL, studentName, type PaymentMethod } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, formatDateNumeric, formatDateTime, localRangeUtc, startOfMonth, todayIso } from '@/lib/admin/dates'
import { resolvePeriod } from '@/lib/admin/periods'
import { panelHref, studentHref } from '@/lib/admin/panel-href'
import { BillingSetup, type BillingRow } from '@/components/admin/billing-setup'
import { DebtActions, DunningButton, GenerateMonthlyButton, type Debtor } from '@/components/admin/billing-widgets'
import { loadDunning } from '@/lib/admin/queries'
import { reminderAge } from '@/lib/admin/dunning'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { VoidButton } from '@/components/admin/void-button'
import { EmptyState, Kpi, Section } from '@/components/admin/ui'
import { Button } from '@/components/ui/button'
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
  const tz = ctx.timezone
  const today = todayIso(tz)
  const period = resolvePeriod(sp.p ?? 'mes', sp.from, sp.to, today)
  const range = localRangeUtc(period.from, period.to, tz)

  const [summaryRes, balances, payments, monthlyStudents, monthlyCharges, activeStudents] = await Promise.all([
    ctx.supabase.rpc('financial_summary', { p_workspace_id: ctx.workspaceId, p_from: range.from, p_to: range.to }),
    ctx.supabase.from('student_balances').select('student_id, balance_cents, open_cents, overdue_cents').eq('workspace_id', ctx.workspaceId).gt('balance_cents', 0),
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
      .select('id, first_name, last_name, billing_mode, preferred_payment_method, default_price_cents, monthly_fee_cents')
      .eq('workspace_id', ctx.workspaceId)
      .eq('status', 'active')
      .order('first_name'),
  ])
  if (activeStudents.error) throw activeStudents.error
  const billingRows: BillingRow[] = (activeStudents.data ?? []).map((st) => ({
    id: st.id,
    name: studentName(st),
    billingMode: st.billing_mode,
    preferredPaymentMethod: st.preferred_payment_method,
    defaultPriceCents: st.default_price_cents,
    monthlyFeeCents: st.monthly_fee_cents,
  }))

  const s = (summaryRes.data ?? {}) as Partial<Summary>
  const debtors = (balances.data ?? []).sort((a, b) => (b.balance_cents ?? 0) - (a.balance_cents ?? 0))
  const debtorIds = debtors.map((d) => d.student_id as string)
  const { data: debtorStudents } = debtorIds.length
    ? await ctx.supabase.from('students').select('id, first_name, last_name, phone, email, preferred_payment_method').in('id', debtorIds)
    : { data: [] as { id: string; first_name: string; last_name: string; phone: string | null; email: string | null; preferred_payment_method: PaymentMethod | null }[] }
  const studentById = new Map((debtorStudents ?? []).map((x) => [x.id, x]))
  const dunning = await loadDunning(ctx, debtorIds)
  const debtorList: Debtor[] = debtors.flatMap((d) => {
    const st = studentById.get(d.student_id as string)
    if (!st) return []
    const info = dunning.get(st.id)
    return [{
      student: { id: st.id, first_name: st.first_name, last_name: st.last_name, phone: st.phone, email: st.email },
      balanceCents: d.balance_cents ?? 0,
      detalle: info?.detalle ?? '',
      reminded: reminderAge(info?.lastReminderAt, today, tz),
    }]
  })
  const totalPending = debtors.reduce((a, d) => a + (d.open_cents ?? 0), 0)
  const totalOverdue = debtors.reduce((a, d) => a + (d.overdue_cents ?? 0), 0)
  const hours = Math.round(((s.minutes_taught ?? 0) / 60) * 10) / 10
  const missingMonthly = Math.max(0, (monthlyStudents.count ?? 0) - (monthlyCharges.count ?? 0))
  const exportHref = `/admin/cobros/exportar?from=${period.from}&to=${addDays(period.to, -1)}`

  return (
    <PanelSheet title='Cobros' description={`Del ${formatDateNumeric(period.from)} al ${formatDateNumeric(addDays(period.to, -1))}`}>
      <nav aria-label='Periodo' className='flex flex-wrap gap-1'>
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
            {p.label}
          </Link>
        ))}
        <details className='w-full'>
          <summary className='cursor-pointer text-sm text-primary py-1'>Otras fechas…</summary>
          <form action='/admin' className='mt-2 flex flex-wrap items-end gap-2 text-sm'>
            <input type='hidden' name='panel' value='cobros' />
            <input type='hidden' name='p' value='rango' />
            {sp.v && <input type='hidden' name='v' value={sp.v} />}
            {sp.d && <input type='hidden' name='d' value={sp.d} />}
            <label className='flex flex-col gap-1'>
              Desde
              <input type='date' name='from' defaultValue={period.from} className='h-10 rounded-md border border-input bg-white px-2' />
            </label>
            <label className='flex flex-col gap-1'>
              Hasta
              <input type='date' name='to' defaultValue={addDays(period.to, -1)} className='h-10 rounded-md border border-input bg-white px-2' />
            </label>
            <Button type='submit' variant='outline' className='h-10 rounded-full'>
              Aplicar
            </Button>
          </form>
        </details>
      </nav>

      <div className='grid grid-cols-2 gap-2'>
        <Kpi label='Cobrado' value={formatCents(s.received_cents ?? 0)} tone='success' hint={s.refunded_cents ? `Devuelto: ${formatCents(s.refunded_cents)}` : undefined} />
        <Kpi label='Te deben (hoy)' value={formatCents(totalPending)} tone={totalPending > 0 ? 'warning' : undefined} hint={totalOverdue ? `${formatCents(totalOverdue)} vencido` : 'Nada vencido'} />
        <Kpi label='Clases realizadas' value={String(s.lessons_completed ?? 0)} hint={`${hours} h impartidas`} />
        <Kpi label='Previsto' value={formatCents(s.expected_cents ?? 0)} hint='Clases programadas del periodo' />
      </div>

      {(monthlyStudents.count ?? 0) > 0 && <GenerateMonthlyButton month={startOfMonth(today)} missing={missingMonthly} />}

      <Section title='Quién te debe' className='mt-2' actions={<DunningButton debtors={debtorList} />}>
        {debtors.length === 0 ? (
          <EmptyState>Nadie tiene pagos pendientes.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white'>
            {debtors.map((d) => {
              const st = studentById.get(d.student_id as string)
              if (!st) return null
              const info = dunning.get(st.id)
              const reminded = reminderAge(info?.lastReminderAt, today, tz)
              return (
                <li key={d.student_id} className='flex items-center justify-between gap-2 px-4 py-2.5'>
                  <Link href={studentHref(sp, st.id)} scroll={false} className='min-w-0 hover:underline'>
                    <p className='font-medium truncate'>{studentName(st)}</p>
                    <p className='text-xs text-muted-foreground tabular'>
                      {formatCents(d.balance_cents)}
                      {(d.overdue_cents ?? 0) > 0 && <span className='text-red-700'> · {formatCents(d.overdue_cents)} vencido</span>}
                    </p>
                    <p className={cn('text-xs', info?.lastReminderAt ? 'text-muted-foreground' : 'text-amber-700')}>
                      {reminded}
                      {!st.phone && !st.email && ' · sin teléfono ni email'}
                    </p>
                  </Link>
                  <DebtActions student={{ ...st, balance_cents: d.balance_cents ?? 0 }} detalle={info?.detalle} />
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      {billingRows.length > 0 && (
        <details className='group mt-6 rounded-xl border bg-white'>
          <summary className='flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden'>
            <span className='text-base font-semibold'>Cómo paga cada alumno</span>
            <span className='flex items-center gap-1 text-sm text-muted-foreground'>
              {billingRows.length} {billingRows.length === 1 ? 'alumno' : 'alumnos'}
              <ChevronDown className='h-4 w-4 transition-transform group-open:rotate-180' aria-hidden />
            </span>
          </summary>
          <div className='border-t px-3 pb-3 pt-2'>
            <p className='mb-2 px-1 text-xs text-muted-foreground'>
              Se guarda al cambiarlo. Al finalizar una clase ya viene marcada la opción que corresponde a cada alumno.
            </p>
            <BillingSetup rows={billingRows} />
          </div>
        </details>
      )}

      <Section title='Cobrado por método' className='mt-2'>
        {Object.keys(s.by_method ?? {}).length === 0 ? (
          <EmptyState>Sin cobros en el periodo.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {Object.entries(s.by_method ?? {}).map(([m, total]) => (
              <li key={m} className='flex justify-between px-4 py-2.5'>
                <span>{PAYMENT_METHOD_LABEL[m as PaymentMethod] ?? m}</span>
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
              <Download aria-hidden /> CSV gestoría
            </a>
          </Button>
        }
      >
        {(payments.data ?? []).length === 0 ? (
          <EmptyState>Sin pagos registrados.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {(payments.data ?? []).map((p) => (
              <li key={p.id} className={cn('flex items-center justify-between gap-2 px-4 py-2', p.voided_at && 'opacity-50')}>
                <div className='min-w-0'>
                  <p className='truncate'>
                    {p.students ? studentName(p.students) : '—'} · {PAYMENT_METHOD_LABEL[p.method]}
                    {p.voided_at && ' · ANULADO'}
                  </p>
                  <p className='text-xs text-muted-foreground'>{formatDateTime(p.received_at, tz)}</p>
                </div>
                <div className='flex items-center gap-1'>
                  <span className='tabular font-medium'>{formatCents(p.amount_cents)}</span>
                  {!p.voided_at && <VoidButton kind='payment' id={p.id} label={`${formatCents(p.amount_cents)} · ${PAYMENT_METHOD_LABEL[p.method]}`} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className='text-xs text-muted-foreground'>
        Control interno de cobros. No es un software de facturación homologado ni sustituye las facturas o libros que requiera tu gestoría.
      </p>
    </PanelSheet>
  )
}
