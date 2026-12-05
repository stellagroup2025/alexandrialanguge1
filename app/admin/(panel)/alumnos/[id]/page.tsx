import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Mail, Phone, Video } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/context'
import {
  BILLING_MODE_LABEL,
  PAYMENT_METHOD_LABEL,
  STUDENT_STATUS_LABEL,
  WEEKDAY_LABELS,
  studentName,
} from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, formatDateNumeric, formatDateTime, formatDayLong, formatTime, todayIso, zonedParts } from '@/lib/admin/dates'
import { lessonPaymentState, lessonStatusState } from '@/lib/admin/lesson-logic'
import { loadAdminData, loadLessons } from '@/lib/admin/queries'
import { AdminDataProvider } from '@/components/admin/admin-data'
import { LessonCard } from '@/components/admin/lesson-card'
import { StudentActions } from '@/components/admin/student-actions'
import { EndSeriesButton, VoidButton } from '@/components/admin/void-button'
import { EmptyState, Kpi, Section, StatusPill } from '@/components/admin/ui'
import { uuidRegex } from '@/lib/admin/ids'

export const metadata: Metadata = { title: 'Alumno' }

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!uuidRegex.test(id)) notFound()
  const ctx = await requireAdmin()
  const tz = ctx.timezone

  const { data: s } = await ctx.supabase.from('students').select('*').eq('id', id).eq('workspace_id', ctx.workspaceId).maybeSingle()
  if (!s) notFound()

  const nowIso = new Date().toISOString()
  const today = todayIso(tz)
  const [adminData, balance, packages, upcoming, history, charges, payments, rules, catalog, messages] = await Promise.all([
    loadAdminData(ctx),
    ctx.supabase.from('student_balances').select('*').eq('student_id', id).maybeSingle(),
    ctx.supabase.from('student_package_balances').select('*').eq('student_id', id).is('voided_at', null).order('purchased_on', { ascending: false }),
    loadLessons(ctx, nowIso, new Date(Date.now() + 120 * 86400000).toISOString(), { studentId: id, limit: 3 }),
    loadLessons(ctx, new Date(Date.now() - 365 * 86400000).toISOString(), nowIso, {
      studentId: id,
      includeCancelled: true,
      limit: 40,
      ascending: false,
    }),
    ctx.supabase
      .from('charges')
      .select('id, kind, description, amount_cents, due_date, voided_at, void_reason, created_at')
      .eq('student_id', id)
      .order('due_date', { ascending: false })
      .limit(60),
    ctx.supabase
      .from('payments')
      .select('id, amount_cents, method, received_at, notes, voided_at, void_reason')
      .eq('student_id', id)
      .order('received_at', { ascending: false })
      .limit(60),
    ctx.supabase.from('recurrence_rules').select('*').eq('student_id', id).eq('active', true).order('created_at'),
    ctx.supabase.from('packages').select('id, name, sessions, price_cents, valid_days').eq('workspace_id', ctx.workspaceId).eq('active', true),
    ctx.supabase.from('message_logs').select('id, template_key, status, created_at').eq('student_id', id).order('created_at', { ascending: false }).limit(5),
  ])

  const chargeIds = (charges.data ?? []).map((c) => c.id)
  const { data: chargeBal } = chargeIds.length
    ? await ctx.supabase.from('charge_balances').select('charge_id, open_cents').in('charge_id', chargeIds)
    : { data: [] as { charge_id: string; open_cents: number }[] }
  const openBy = new Map((chargeBal ?? []).map((c) => [c.charge_id as string, c.open_cents ?? 0]))

  const b = balance.data
  const balanceCents = b?.balance_cents ?? 0
  const activePackages = (packages.data ?? []).filter((p) => (p.sessions_remaining ?? 0) > 0 && (!p.expires_on || p.expires_on >= today))
  const packageRemaining = activePackages.reduce((a, p) => a + (p.sessions_remaining ?? 0), 0)
  const next = upcoming[0]
  const monthStart = today.slice(0, 7)
  const lessonsThisMonth = history.filter((l) => l.status === 'completed' && zonedParts(l.starts_at, tz).date.startsWith(monthStart)).length

  // Movimientos: cargos y pagos en una sola línea temporal.
  const movements = [
    ...(charges.data ?? []).map((c) => ({
      id: c.id,
      type: 'charge' as const,
      date: c.due_date,
      label: c.description,
      amount: c.amount_cents,
      voided: !!c.voided_at,
      voidReason: c.void_reason,
      open: openBy.get(c.id) ?? 0,
      kind: c.kind,
    })),
    ...(payments.data ?? []).map((p) => ({
      id: p.id,
      type: 'payment' as const,
      date: zonedParts(p.received_at, tz).date,
      label: `${PAYMENT_METHOD_LABEL[p.method]}${p.notes ? ` · ${p.notes}` : ''}`,
      amount: p.amount_cents,
      voided: !!p.voided_at,
      voidReason: p.void_reason,
      open: 0,
      kind: p.method,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.type === 'payment' ? -1 : 1))

  const waVars = {
    nombre: s.first_name,
    saldo: formatCents(Math.max(0, balanceCents)),
    importe: formatCents(s.default_price_cents),
    sesiones: String(packageRemaining),
    clases: String(lessonsThisMonth),
    enlace: s.meeting_url ?? ctx.settings.default_meeting_url ?? '',
    fecha: next ? formatDayLong(zonedParts(next.starts_at, tz).date) : '',
    hora: next ? formatTime(next.starts_at, tz) : '',
    duracion: String(s.default_duration_min),
  }

  return (
    <AdminDataProvider value={adminData}>
      <Link href='/admin/alumnos' className='inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline mb-3'>
        <ArrowLeft className='h-4 w-4' aria-hidden /> Alumnos
      </Link>

      <div className='flex flex-wrap items-start justify-between gap-3 mb-4'>
        <div className='min-w-0'>
          <h1 className='text-2xl md:text-3xl font-semibold tracking-tight'>{studentName(s)}</h1>
          <div className='mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
            {s.level && <StatusPill tone='info'>{s.level}</StatusPill>}
            {s.status !== 'active' && <StatusPill tone='neutral'>{STUDENT_STATUS_LABEL[s.status]}</StatusPill>}
            <span>{BILLING_MODE_LABEL[s.billing_mode]}</span>
            {s.billing_mode === 'monthly_fixed' && s.monthly_fee_cents ? <span>· {formatCents(s.monthly_fee_cents)}/mes</span> : null}
            <span>· {formatCents(s.default_price_cents)} / {s.default_duration_min} min</span>
          </div>
          <div className='mt-2 flex flex-wrap gap-3 text-sm'>
            {s.phone && (
              <a href={`tel:${s.phone}`} className='inline-flex items-center gap-1 hover:underline'>
                <Phone className='h-4 w-4' aria-hidden /> {s.phone}
              </a>
            )}
            {s.email && (
              <a href={`mailto:${s.email}`} className='inline-flex items-center gap-1 hover:underline'>
                <Mail className='h-4 w-4' aria-hidden /> {s.email}
              </a>
            )}
            {s.meeting_url && (
              <a href={s.meeting_url} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-1 hover:underline'>
                <Video className='h-4 w-4' aria-hidden /> Videollamada
              </a>
            )}
          </div>
        </div>
        <StudentActions
          student={{ ...s, id: s.id }}
          status={s.status}
          balanceCents={balanceCents}
          creditCents={b?.credit_cents ?? 0}
          packages={catalog.data ?? []}
          waVars={waVars}
        />
      </div>

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3'>
        <Kpi
          label={balanceCents < 0 ? 'Saldo a favor' : 'Pendiente'}
          value={formatCents(Math.abs(balanceCents))}
          tone={balanceCents > 0 ? ((b?.overdue_cents ?? 0) > 0 ? 'danger' : 'warning') : balanceCents < 0 ? 'success' : undefined}
          hint={(b?.overdue_cents ?? 0) > 0 ? `${formatCents(b!.overdue_cents)} vencido` : undefined}
        />
        <Kpi label='Bono disponible' value={activePackages.length ? `${packageRemaining} clases` : '—'} />
        <Kpi label='Próxima clase' value={next ? formatTime(next.starts_at, tz) : '—'} hint={next ? formatDateTime(next.starts_at, tz) : undefined} />
        <Kpi label='Clases este mes' value={String(lessonsThisMonth)} />
      </div>

      {s.private_notes && (
        <Section title='Notas privadas'>
          <p className='whitespace-pre-wrap rounded-xl border bg-white p-3 text-sm'>{s.private_notes}</p>
        </Section>
      )}
      {(s.goals || s.payer_name) && (
        <div className='mt-3 grid gap-2 sm:grid-cols-2 text-sm'>
          {s.goals && (
            <p className='rounded-xl border bg-white p-3'>
              <span className='font-medium'>Objetivos:</span> {s.goals}
            </p>
          )}
          {s.payer_name && (
            <p className='rounded-xl border bg-white p-3'>
              <span className='font-medium'>Responsable de pago:</span> {s.payer_name} {s.payer_phone && `· ${s.payer_phone}`}
            </p>
          )}
        </div>
      )}

      <Section title='Próximas clases'>
        {upcoming.length === 0 ? (
          <EmptyState>Sin clases programadas.</EmptyState>
        ) : (
          <div className='space-y-2'>
            {upcoming.map((l) => (
              <LessonCard key={l.id} lesson={l} />
            ))}
          </div>
        )}
      </Section>

      <Section title='Horario fijo'>
        {(rules.data ?? []).length === 0 ? (
          <EmptyState>Sin horario recurrente. Créalo con «Clase» → Repetir.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white'>
            {(rules.data ?? []).map((r) => (
              <li key={r.id} className='flex items-center justify-between gap-2 px-4 py-2.5 text-sm'>
                <span>
                  {r.weekdays.map((w) => WEEKDAY_LABELS[w]).join(', ')} · {r.local_time.slice(0, 5)} · {r.duration_min} min
                  {r.interval_weeks > 1 && ` · cada ${r.interval_weeks} semanas`}
                  {r.until && ` · hasta ${formatDateNumeric(r.until)}`}
                </span>
                <EndSeriesButton ruleId={r.id} fromDate={addDays(today, 1)} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {(packages.data ?? []).length > 0 && (
        <Section title='Bonos'>
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {(packages.data ?? []).map((p) => (
              <li key={p.student_package_id} className='flex items-center justify-between gap-2 px-4 py-2.5'>
                <span>
                  {p.name} · comprado {formatDateNumeric(p.purchased_on!)}
                  {p.expires_on && ` · caduca ${formatDateNumeric(p.expires_on)}`}
                </span>
                <StatusPill tone={(p.sessions_remaining ?? 0) > 0 ? 'success' : 'neutral'}>
                  {p.sessions_remaining}/{p.sessions_total}
                </StatusPill>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title='Movimientos'>
        {movements.length === 0 ? (
          <EmptyState>Sin cargos ni pagos todavía.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {movements.map((m) => (
              <li key={`${m.type}-${m.id}`} className={m.voided ? 'px-4 py-2.5 opacity-50' : 'px-4 py-2.5'}>
                <div className='flex items-center justify-between gap-2'>
                  <div className='min-w-0'>
                    <p className='truncate'>
                      <span className='text-muted-foreground tabular'>{formatDateNumeric(m.date)}</span> · {m.label}
                    </p>
                    {m.voided && <p className='text-xs'>Anulado: {m.voidReason}</p>}
                  </div>
                  <div className='flex items-center gap-1 shrink-0'>
                    {m.type === 'charge' && !m.voided && m.open > 0 && <StatusPill tone='warning'>Pend. {formatCents(m.open)}</StatusPill>}
                    <span className={m.type === 'payment' ? 'tabular font-medium text-emerald-700' : 'tabular font-medium'}>
                      {m.type === 'payment' ? '+' : '−'}
                      {formatCents(m.amount)}
                    </span>
                    {!m.voided && <VoidButton kind={m.type} id={m.id} label={`${m.label} · ${formatCents(m.amount)}`} />}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title='Historial de clases'>
        {history.length === 0 ? (
          <EmptyState>Sin clases anteriores.</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {history.map((l) => {
              const st = lessonStatusState(l.status, l.starts_at)
              const pay = lessonPaymentState({ status: l.status, billing: l.billing, billingMode: s.billing_mode, charge: l.charge })
              return (
                <li key={l.id} className='flex flex-wrap items-center justify-between gap-2 px-4 py-2.5'>
                  <span className='tabular'>
                    {formatDateTime(l.starts_at, tz)} · {l.duration_min} min
                  </span>
                  <span className='flex gap-1'>
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    {l.status === 'completed' && <StatusPill tone={pay.tone}>{pay.label}</StatusPill>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <p className='mt-2 text-xs text-muted-foreground'>
          Para finalizar o corregir una clase pasada, ábrela en la{' '}
          <Link href='/admin/agenda?v=pendientes' className='underline'>
            agenda
          </Link>
          .
        </p>
      </Section>

      {(messages.data ?? []).length > 0 && (
        <Section title='Últimos WhatsApp'>
          <ul className='text-sm text-muted-foreground space-y-1'>
            {(messages.data ?? []).map((m) => (
              <li key={m.id}>
                {formatDateTime(m.created_at, tz)} · {m.template_key ?? 'mensaje libre'} ·{' '}
                {m.status === 'sent' ? 'enviado' : 'abierto (sin confirmar envío)'}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </AdminDataProvider>
  )
}
