import type { Metadata } from 'next'
import Link from 'next/link'
import { Download } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/context'
import { PAYMENT_METHOD_LABEL, studentName, type PaymentMethod } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, formatDateNumeric, formatDateTime, localRangeUtc, startOfMonth, todayIso } from '@/lib/admin/dates'
import { resolvePeriod } from '@/lib/admin/periods'
import { loadAdminData } from '@/lib/admin/queries'
import { AdminDataProvider } from '@/components/admin/admin-data'
import { DebtActions, GenerateMonthlyButton } from '@/components/admin/billing-widgets'
import { VoidButton } from '@/components/admin/void-button'
import { EmptyState, Kpi, PageHeader, Section } from '@/components/admin/ui'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Cobros' }

type Summary = {
  received_cents: number
  refunded_cents: number
  lessons_completed: number
  minutes_taught: number
  billed_cents: number
  expected_cents: number
  by_method: Record<string, number>
  by_student: { student_id: string; name: string; total: number }[]
}

const PERIODS = [
  { key: 'hoy', label: 'Hoy' },
  { key: 'semana', label: 'Esta semana' },
  { key: 'mes', label: 'Este mes' },
  { key: 'mes-anterior', label: 'Mes anterior' },
  { key: 'rango', label: 'Personalizado' },
] as const

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ p?: string; from?: string; to?: string }> }) {
  const ctx = await requireAdmin()
  const tz = ctx.timezone
  const today = todayIso(tz)
  const sp = await searchParams
  const period = resolvePeriod(sp.p, sp.from, sp.to, today)
  const range = localRangeUtc(period.from, period.to, tz)

  const [adminData, summaryRes, balances, payments, monthlyStudents, monthlyCharges] = await Promise.all([
    loadAdminData(ctx),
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
  ])

  const s = (summaryRes.data ?? {}) as Partial<Summary>
  const debtors = balances.data ?? []
  const debtorIds = debtors.map((d) => d.student_id as string)
  const { data: debtorStudents } = debtorIds.length
    ? await ctx.supabase.from('students').select('id, first_name, last_name, phone, preferred_payment_method').in('id', debtorIds)
    : { data: [] as { id: string; first_name: string; last_name: string; phone: string | null; preferred_payment_method: PaymentMethod | null }[] }
  const studentById = new Map((debtorStudents ?? []).map((x) => [x.id, x]))
  const totalPending = debtors.reduce((a, d) => a + (d.open_cents ?? 0), 0)
  const totalOverdue = debtors.reduce((a, d) => a + (d.overdue_cents ?? 0), 0)
  const hours = Math.round(((s.minutes_taught ?? 0) / 60) * 10) / 10
  const missingMonthly = Math.max(0, (monthlyStudents.count ?? 0) - (monthlyCharges.count ?? 0))
  const exportHref = `/admin/cobros/exportar?from=${period.from}&to=${addDays(period.to, -1)}`

  return (
    <AdminDataProvider value={adminData}>
      <PageHeader
        title='Cobros'
        subtitle={`Del ${formatDateNumeric(period.from)} al ${formatDateNumeric(addDays(period.to, -1))}`}
        actions={
          <Button asChild variant='outline' className='h-10 rounded-full'>
            <a href={exportHref} download>
              <Download aria-hidden /> CSV para la gestoría
            </a>
          </Button>
        }
      />

      <nav aria-label='Periodo' className='mb-3 flex gap-1 overflow-x-auto'>
        {PERIODS.filter((p) => p.key !== 'rango').map((p) => (
          <Link
            key={p.key}
            href={`/admin/cobros?p=${p.key}`}
            aria-current={period.key === p.key ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
              period.key === p.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-white hover:bg-accent',
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <form className='mb-4 flex flex-wrap items-end gap-2 text-sm'>
        <input type='hidden' name='p' value='rango' />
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

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3'>
        <Kpi label='Cobrado' value={formatCents(s.received_cents ?? 0)} tone='success' hint={s.refunded_cents ? `Devuelto: ${formatCents(s.refunded_cents)}` : undefined} />
        <Kpi label='Pendiente (total)' value={formatCents(totalPending)} tone={totalPending > 0 ? 'warning' : undefined} hint={totalOverdue ? `${formatCents(totalOverdue)} vencido` : 'Nada vencido'} />
        <Kpi label='Clases realizadas' value={String(s.lessons_completed ?? 0)} hint={`${hours} h impartidas`} />
        <Kpi label='Previsto por cobrar' value={formatCents(s.expected_cents ?? 0)} hint='Clases programadas del periodo' />
      </div>

      {(monthlyStudents.count ?? 0) > 0 && (
        <div className='mt-4'>
          <GenerateMonthlyButton month={startOfMonth(today)} missing={missingMonthly} />
        </div>
      )}

      <Section title='Pendiente de cobro por alumno'>
        {debtors.length === 0 ? (
          <EmptyState>Nadie tiene pagos pendientes.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white'>
            {debtors
              .sort((a, b) => (b.balance_cents ?? 0) - (a.balance_cents ?? 0))
              .map((d) => {
                const st = studentById.get(d.student_id as string)
                if (!st) return null
                return (
                  <li key={d.student_id} className='flex items-center justify-between gap-2 px-4 py-2.5'>
                    <Link href={`/admin/alumnos/${st.id}`} className='min-w-0 hover:underline'>
                      <p className='font-medium truncate'>{studentName(st)}</p>
                      <p className='text-xs text-muted-foreground tabular'>
                        {formatCents(d.balance_cents)}
                        {(d.overdue_cents ?? 0) > 0 && <span className='text-red-700'> · {formatCents(d.overdue_cents)} vencido</span>}
                      </p>
                    </Link>
                    <DebtActions student={{ ...st, balance_cents: d.balance_cents ?? 0 }} />
                  </li>
                )
              })}
          </ul>
        )}
      </Section>

      <div className='grid gap-4 md:grid-cols-2'>
        <Section title='Por método de pago'>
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
        <Section title='Por alumno'>
          {(s.by_student ?? []).length === 0 ? (
            <EmptyState>Sin cobros en el periodo.</EmptyState>
          ) : (
            <ul className='divide-y rounded-xl border bg-white text-sm'>
              {(s.by_student ?? []).map((x) => (
                <li key={x.student_id} className='flex justify-between px-4 py-2.5'>
                  <Link href={`/admin/alumnos/${x.student_id}`} className='hover:underline truncate'>
                    {x.name}
                  </Link>
                  <span className='tabular font-medium'>{formatCents(x.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title='Pagos del periodo'>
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

      <p className='mt-6 text-xs text-muted-foreground'>
        Estos informes son un control interno de cobros. No es un software de facturación homologado ni sustituye las facturas
        o libros que requiera tu gestoría.
      </p>
    </AdminDataProvider>
  )
}
