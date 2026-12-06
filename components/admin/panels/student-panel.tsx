import { Mail, Phone, Video } from 'lucide-react'
import { meetingName, meetingShort } from '@/lib/admin/meeting'
import type { AdminContext } from '@/lib/admin/context'
import { BILLING_MODE_LABEL, PAYMENT_METHOD_LABEL, STUDENT_STATUS_LABEL, WEEKDAY_LABELS, studentName } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, formatDateNumeric, formatDateTime, formatDayLong, formatTime, todayIso, zonedParts } from '@/lib/admin/dates'
import { lessonPaymentState, lessonStatusState } from '@/lib/admin/lesson-logic'
import { loadDunning, loadLessons, loadTeam } from '@/lib/admin/queries'
import { uuidRegex } from '@/lib/admin/ids'
import { LessonCard } from '@/components/admin/lesson-card'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { StudentActions } from '@/components/admin/student-actions'
import { StudentRoom } from '@/components/admin/video-settings'
import { loadVideoStatus } from '@/lib/integrations/service'
import { EndSeriesButton, VoidButton } from '@/components/admin/void-button'
import { EmptyState, Kpi, Section, StatusPill } from '@/components/admin/ui'
import { getI18n } from '@/lib/i18n/server'

/** Nombres de las plantillas de serie, para el historial de mensajes. */
const TEMPLATE_LABEL: Record<string, string> = {
  reminder: 'Recordatorio de clase',
  confirmation: 'Confirmación de clase',
  reschedule: 'Cambio de horario',
  cancellation: 'Cancelación',
  payment_pending: 'Pago pendiente',
  payment_received: 'Confirmación de cobro',
  monthly_summary: 'Resumen mensual',
  package_low: 'Bono próximo a agotarse',
}

/** Todo sobre un alumno, en un panel encima del calendario. */
export async function StudentPanel({ ctx, id }: { ctx: AdminContext; id: string }) {
  const tz = ctx.timezone
  const { t, lang } = await getI18n()
  const s = uuidRegex.test(id)
    ? (await ctx.supabase.from('students').select('*').eq('id', id).eq('workspace_id', ctx.workspaceId).maybeSingle()).data
    : null
  if (!s) {
    return (
      <PanelSheet title='Alumno no encontrado'>
        <EmptyState>{t('Este alumno no existe o no tienes acceso.')}</EmptyState>
      </PanelSheet>
    )
  }

  const nowIso = new Date().toISOString()
  const today = todayIso(tz)
  const [balance, packages, upcoming, history, charges, payments, rules, catalog, messages, video] = await Promise.all([
    ctx.supabase.from('student_balances').select('*').eq('student_id', id).maybeSingle(),
    ctx.supabase.from('student_package_balances').select('*').eq('student_id', id).is('voided_at', null).order('purchased_on', { ascending: false }),
    loadLessons(ctx, nowIso, new Date(Date.now() + 120 * 86400000).toISOString(), { studentId: id, limit: 3 }),
    loadLessons(ctx, new Date(Date.now() - 365 * 86400000).toISOString(), nowIso, { studentId: id, includeCancelled: true, limit: 40, ascending: false }),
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
    ctx.supabase.from('message_logs').select('id, template_key, channel, status, created_at').eq('student_id', id).order('created_at', { ascending: false }).limit(5),
    loadVideoStatus(ctx),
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
    })),
    ...(payments.data ?? []).map((p) => ({
      id: p.id,
      type: 'payment' as const,
      date: zonedParts(p.received_at, tz).date,
      label: `${t(PAYMENT_METHOD_LABEL[p.method])}${p.notes ? ` · ${p.notes}` : ''}`,
      amount: p.amount_cents,
      voided: !!p.voided_at,
      voidReason: p.void_reason,
      open: 0,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.type === 'payment' ? -1 : 1))

  const waVars = {
    nombre: s.first_name,
    saldo: formatCents(Math.max(0, balanceCents)),
    detalle: (await loadDunning(ctx, [s.id])).get(s.id)?.detalle,
    importe: formatCents(s.default_price_cents),
    sesiones: String(packageRemaining),
    clases: String(lessonsThisMonth),
    enlace: s.meeting_url ?? ctx.settings.default_meeting_url ?? '',
    fecha: next ? formatDayLong(zonedParts(next.starts_at, tz).date) : '',
    hora: next ? formatTime(next.starts_at, tz) : '',
    duracion: String(s.default_duration_min),
  }

  // Cuenta maestra y gerencia ven de quién es el alumno.
  const teacher = ctx.seesAll ? (await loadTeam(ctx)).find((m) => m.user_id === s.teacher_id) : undefined
  const teacherLabel = ctx.seesAll ? (teacher ? teacher.display_name || teacher.email : t('Sin profesor asignado')) : null

  return (
    <PanelSheet
      size='xl'
      title={studentName(s)}
      description={
        <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
          {s.level && <StatusPill tone='info'>{s.level}</StatusPill>}
          {s.status !== 'active' && <StatusPill tone='neutral'>{t(STUDENT_STATUS_LABEL[s.status])}</StatusPill>}
          {s.erased_at && <StatusPill tone='neutral'>Datos personales borrados</StatusPill>}
          {teacherLabel && <StatusPill tone={teacher ? 'info' : 'warning'}>{teacherLabel}</StatusPill>}
          <span>{t(BILLING_MODE_LABEL[s.billing_mode])}</span>
          {s.billing_mode === 'monthly_fixed' && s.monthly_fee_cents ? <span>· {t('{amount}/mes', { amount: formatCents(s.monthly_fee_cents) })}</span> : null}
          <span>
            · {formatCents(s.default_price_cents)} / {s.default_duration_min} min
          </span>
        </span>
      }
    >
      {/* En ordenador, dos columnas: el alumno y sus clases a la izquierda; el dinero y el historial a la derecha. */}
      <div className='grid gap-x-6 gap-y-3 lg:grid-cols-2'>
      <div className='grid min-w-0 content-start gap-3'>
      <div className='flex flex-wrap gap-3 text-sm'>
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
          <a href={s.meeting_url} target='_blank' rel='noopener noreferrer' className='inline-flex min-w-0 max-w-full items-center gap-1 hover:underline'>
            <Video className='h-4 w-4 shrink-0' aria-hidden /> {t(meetingName(s.meeting_url))}:{' '}
            <span className='truncate'>{meetingShort(s.meeting_url)}</span>
          </a>
        )}
      </div>

      <StudentRoom
        studentId={s.id}
        provider={s.meeting_provider}
        url={s.meeting_url}
        available={video.filter((v) => v.status === 'conectado').map((v) => v.provider)}
      />

      <div>
        <StudentActions
          student={{ ...s, id: s.id }}
          status={s.status}
          erased={!!s.erased_at}
          balanceCents={balanceCents}
          creditCents={b?.credit_cents ?? 0}
          packages={catalog.data ?? []}
          waVars={waVars}
        />
      </div>

      <div className='grid grid-cols-2 gap-2'>
        <Kpi
          label={balanceCents < 0 ? 'Saldo a favor' : 'Pendiente'}
          value={formatCents(Math.abs(balanceCents))}
          tone={balanceCents > 0 ? ((b?.overdue_cents ?? 0) > 0 ? 'danger' : 'warning') : balanceCents < 0 ? 'success' : undefined}
          hint={(b?.overdue_cents ?? 0) > 0 ? t('{amount} vencido', { amount: formatCents(b!.overdue_cents) }) : undefined}
        />
        <Kpi label='Bono disponible' value={activePackages.length ? t('{n} clases', { n: packageRemaining }) : '—'} />
      </div>

      {s.private_notes && <p className='whitespace-pre-wrap rounded-xl border bg-white p-3 text-sm'>{s.private_notes}</p>}
      {(s.goals || s.payer_name) && (
        <div className='grid gap-2 text-sm'>
          {s.goals && (
            <p className='rounded-xl border bg-white p-3'>
              <span className='font-medium'>{t('Objetivos:')}</span> {s.goals}
            </p>
          )}
          {s.payer_name && (
            <p className='rounded-xl border bg-white p-3'>
              <span className='font-medium'>{t('Responsable de pago:')}</span> {s.payer_name} {s.payer_phone && `· ${s.payer_phone}`}
            </p>
          )}
        </div>
      )}

      <Section title='Próximas clases' className='mt-2'>
        {upcoming.length === 0 ? (
          <EmptyState>{t('Sin clases programadas.')}</EmptyState>
        ) : (
          <div className='space-y-2'>
            {upcoming.map((l) => (
              <LessonCard key={l.id} lesson={l} compact />
            ))}
          </div>
        )}
      </Section>

      <Section title='Horario fijo' className='mt-2'>
        {(rules.data ?? []).length === 0 ? (
          <EmptyState>{t('Sin horario fijo. Crea una clase y elige «Repetir».')}</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white'>
            {(rules.data ?? []).map((r) => (
              <li key={r.id} className='flex items-center justify-between gap-2 px-4 py-2.5 text-sm'>
                <span>
                  {r.weekdays.map((w) => t(WEEKDAY_LABELS[w])).join(', ')} · {r.local_time.slice(0, 5)} · {r.duration_min} min
                  {r.interval_weeks > 1 && ` · ${t('cada {n} semanas', { n: r.interval_weeks })}`}
                  {r.until && ` · ${t('hasta {date}', { date: formatDateNumeric(r.until, lang) })}`}
                </span>
                <EndSeriesButton ruleId={r.id} fromDate={addDays(today, 1)} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {(packages.data ?? []).length > 0 && (
        <Section title='Bonos' className='mt-2'>
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {(packages.data ?? []).map((p) => (
              <li key={p.student_package_id} className='flex items-center justify-between gap-2 px-4 py-2.5'>
                <span>
                  {p.name} · {t('comprado {date}', { date: formatDateNumeric(p.purchased_on!, lang) })}
                  {p.expires_on && ` · ${t('caduca {date}', { date: formatDateNumeric(p.expires_on, lang) })}`}
                </span>
                <StatusPill tone={(p.sessions_remaining ?? 0) > 0 ? 'success' : 'neutral'}>
                  {p.sessions_remaining}/{p.sessions_total}
                </StatusPill>
              </li>
            ))}
          </ul>
        </Section>
      )}

      </div>
      <div className='grid min-w-0 content-start gap-3'>
      <Section title='Pagos y cargos' className='mt-2 lg:mt-0'>
        {movements.length === 0 ? (
          <EmptyState>{t('Sin cargos ni pagos todavía.')}</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {movements.map((m) => (
              <li key={`${m.type}-${m.id}`} className={m.voided ? 'px-4 py-2.5 opacity-50' : 'px-4 py-2.5'}>
                <div className='flex items-center justify-between gap-2'>
                  <div className='min-w-0'>
                    <p className='truncate'>
                      <span className='text-muted-foreground tabular'>{formatDateNumeric(m.date, lang)}</span> · {m.label}
                    </p>
                    {m.voided && <p className='text-xs'>{t('Anulado: {reason}', { reason: m.voidReason ?? '' })}</p>}
                  </div>
                  <div className='flex items-center gap-1 shrink-0'>
                    {m.type === 'charge' && !m.voided && m.open > 0 && <StatusPill tone='warning'>{t('Pend. {amount}', { amount: formatCents(m.open) })}</StatusPill>}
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

      <Section title='Clases anteriores' className='mt-2'>
        {history.length === 0 ? (
          <EmptyState>{t('Sin clases anteriores.')}</EmptyState>
        ) : (
          <ul className='divide-y rounded-xl border bg-white text-sm'>
            {history.map((l) => {
              const st = lessonStatusState(l.status, l.starts_at)
              const pay = lessonPaymentState({ status: l.status, billing: l.billing, billingMode: s.billing_mode, charge: l.charge })
              return (
                <li key={l.id} className='flex flex-wrap items-center justify-between gap-2 px-4 py-2.5'>
                  <span className='tabular'>
                    {formatDateTime(l.starts_at, tz, lang)} · {l.duration_min} min
                  </span>
                  <span className='flex gap-1'>
                    <StatusPill tone={st.tone}>{t(st.label)}</StatusPill>
                    {l.status === 'completed' && <StatusPill tone={pay.tone}>{t(pay.label)}</StatusPill>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <p className='mt-2 text-xs text-muted-foreground'>{t('Para finalizar o corregir una clase, tócala en el calendario.')}</p>
      </Section>

      {(messages.data ?? []).length > 0 && (
        <Section title='Últimos mensajes' className='mt-2'>
          <ul className='text-sm text-muted-foreground space-y-1'>
            {(messages.data ?? []).map((m) => (
              <li key={m.id}>
                {formatDateTime(m.created_at, tz, lang)} · {m.channel === 'email_link' ? 'Email' : 'WhatsApp'} ·{' '}
                {(m.template_key && TEMPLATE_LABEL[m.template_key] && t(TEMPLATE_LABEL[m.template_key])) ?? m.template_key ?? t('mensaje libre')} ·{' '}
                {m.status === 'sent' ? t('enviado') : t('abierto (sin confirmar envío)')}
              </li>
            ))}
          </ul>
        </Section>
      )}
      </div>
      </div>
    </PanelSheet>
  )
}
