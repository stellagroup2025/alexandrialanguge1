'use client'

import { meetingName } from '@/lib/admin/meeting'
import Link from 'next/link'
import { useState } from 'react'
import {
  CalendarClock,
  Check,
  CheckCheck,
  ChevronRight,
  CircleDot,
  Copy,
  Euro,
  ExternalLink,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  StickyNote,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  cancelLessonAction,
  deleteLessonAction,
  reopenLessonAction,
  setConfirmationAction,
} from '@/app/admin/actions/lessons'
import { CONFIRMATION_LABEL, studentName } from '@/lib/admin/labels'
import { lessonPaymentState, lessonStatusState, type Tone } from '@/lib/admin/lesson-logic'
import { formatCents } from '@/lib/admin/money'
import { formatDateNumeric, formatDayLong, formatTime, zonedParts } from '@/lib/admin/dates'
import { schoolDayOff } from '@/lib/admin/school-calendar'
import type { LessonView } from '@/lib/admin/queries'
import type { T } from '@/lib/i18n/core'
import type { Attendance } from '@/lib/integrations/attendance'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { FinishLessonDialog } from './finish-lesson-dialog'
import { LessonFormDialog } from './lesson-form-dialog'
import { PaymentDialog } from './payment-dialog'
import { Field, Sheet, StatusPill } from './ui'
import { useServerAction } from './use-server-action'
import { WhatsAppDialog } from './whatsapp-dialog'
import { usePanelLinks } from './panel-sheet'
import { studentBlockClass } from './student-color'

const ATTENDANCE_TONE: Record<Attendance['state'], Tone> = { in_call: 'info', connected: 'success', absent: 'warning' }

const CONFIRM_TONE: Record<string, Tone> = {
  unconfirmed: 'neutral',
  confirmed: 'success',
  declined: 'danger',
  change_requested: 'warning',
}

/** Texto de asistencia (Zoom/Meet) para el panel, en el idioma del panel. */
function attendanceText(a: Attendance, t: T) {
  if (a.state === 'absent') return t('No se conectó')
  if (a.state === 'in_call') return t('En la llamada · {n} min', { n: a.minutes })
  return t('Se conectó · {n} min', { n: a.minutes })
}

type DialogKind = 'finish' | 'pay' | 'wa' | 'edit' | 'duplicate' | 'cancel' | 'reopen' | null

export function LessonCard({
  lesson,
  highlight,
  compact,
  variant = 'card',
  onClose,
}: {
  lesson: LessonView
  highlight?: boolean
  compact?: boolean
  /** 'popover': la tarjeta que sale junto a la clase en el calendario (con su botón de cerrar). */
  variant?: 'card' | 'popover'
  onClose?: () => void
}) {
  const data = useAdminData()
  const tz = data.timezone
  const [dialog, setDialog] = useState<DialogKind>(null)
  const [waTemplate, setWaTemplate] = useState<string>('reminder')
  const [reason, setReason] = useState('')
  const [cancelScope, setCancelScope] = useState<'single' | 'series'>('single')
  const { run, pending } = useServerAction()
  const links = usePanelLinks()
  const { t, lang } = useI18n()

  const s = lesson.student
  const status = lessonStatusState(lesson.status, lesson.starts_at)
  const pay = lessonPaymentState({
    status: lesson.status,
    billing: lesson.billing,
    billingMode: s.billing_mode,
    charge: lesson.charge,
  })
  const meetingUrl = lesson.meeting_url ?? s.meeting_url ?? data.defaults.meetingUrl
  const isOpen = lesson.status === 'scheduled' || lesson.status === 'no_show'
  const isDone = lesson.status === 'completed'
  const owes = isDone && lesson.charge && lesson.charge.open_cents > 0
  const parts = zonedParts(lesson.starts_at, tz)
  // Ese día los alumnos no tienen cole: es fácil que la cancelen (sólo informa).
  const school = lesson.status === 'scheduled' ? schoolDayOff(parts.date, s.school_town) : null
  const schoolPill = school && (
    <StatusPill tone='warning'>{t('Sin cole ({reason}): puede que cancelen', { reason: t(school.label) })}</StatusPill>
  )

  const waVars = {
    nombre: s.first_name,
    fecha: formatDayLong(parts.date),
    hora: parts.time,
    duracion: String(lesson.duration_min),
    importe: formatCents(lesson.price_cents),
    saldo: formatCents(Math.max(0, s.balance_cents)),
    // Si sólo debe esta clase, el detalle es ella (en la ficha y en Cobros sale todo).
    detalle:
      owes && s.balance_cents === lesson.charge!.open_cents
        ? `· Clase ${formatDateNumeric(parts.date)} ${parts.time}: ${formatCents(lesson.charge!.open_cents)}`
        : undefined,
    enlace: meetingUrl ?? '',
    sesiones: String(s.package_remaining),
  }

  function openWa(template: string) {
    setWaTemplate(template)
    setDialog('wa')
  }

  async function setConfirmation(value: string) {
    await run(() => setConfirmationAction({ lessonId: lesson.id, status: value }), {
      success: t('Marcada como: {state}', {
        state: t(CONFIRMATION_LABEL[value as keyof typeof CONFIRMATION_LABEL]).toLowerCase(),
      }),
    })
  }

  async function doCancel() {
    const r = await run(
      () => cancelLessonAction({ lessonId: lesson.id, reason: reason || undefined, scope: cancelScope }),
      { success: cancelScope === 'series' ? 'Clase y serie canceladas.' : 'Clase cancelada.' },
    )
    if (r?.ok) {
      setDialog(null)
      openWa('cancellation')
    }
  }

  async function doReopen() {
    const r = await run(() => reopenLessonAction({ lessonId: lesson.id, reason }), {
      success: 'Clase reabierta. El cargo se ha anulado y los pagos quedan como saldo a favor.',
    })
    if (r?.ok) setDialog(null)
  }

  async function doDelete() {
    if (!window.confirm(t('¿Eliminar esta clase programada? Esta acción no se puede deshacer.'))) return
    await run(() => deleteLessonAction({ lessonId: lesson.id }), { success: 'Clase eliminada.' })
  }

  const menu = (triggerClass: string) => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant='ghost' size='icon' className={triggerClass} aria-label={t('Más acciones')}>
                  {pending ? <Loader2 className='animate-spin' /> : <MoreHorizontal />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-60'>
                {isOpen && (
                  <>
                    <DropdownMenuLabel className='text-xs text-muted-foreground'>{t('Confirmación')}</DropdownMenuLabel>
                    {lesson.confirmation_status !== 'confirmed' && (
                      <DropdownMenuItem onSelect={() => setConfirmation('confirmed')}>
                        <CheckCheck /> {t('Marcar confirmada')}
                      </DropdownMenuItem>
                    )}
                    {lesson.confirmation_status !== 'change_requested' && (
                      <DropdownMenuItem onSelect={() => setConfirmation('change_requested')}>
                        <CalendarClock /> {t('Pide cambio de hora')}
                      </DropdownMenuItem>
                    )}
                    {lesson.confirmation_status !== 'unconfirmed' && (
                      <DropdownMenuItem onSelect={() => setConfirmation('unconfirmed')}>
                        <RotateCcw /> {t('Quitar confirmación')}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => openWa('confirmation')}>
                      <MessageCircle /> {t('Pedir confirmación')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setDialog('edit')}>
                      <CalendarClock /> {t('Reprogramar / editar')}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem onSelect={() => setDialog('duplicate')}>
                  <Copy /> {t('Duplicar')}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={links.student(s.id)} scroll={false}>
                    <User /> {t('Ficha del alumno')}
                  </Link>
                </DropdownMenuItem>
                {isOpen && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setReason('')
                        setCancelScope('single')
                        setDialog('cancel')
                      }}
                      className='text-red-700 focus:text-red-700'
                    >
                      <X /> {t('Cancelar clase')}
                    </DropdownMenuItem>
                    {lesson.status === 'scheduled' && (
                      <DropdownMenuItem onSelect={doDelete} className='text-red-700 focus:text-red-700'>
                        <Trash2 /> {t('Eliminar (creada por error)')}
                      </DropdownMenuItem>
                    )}
                  </>
                )}
                {isDone && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setReason('')
                        setDialog('reopen')
                      }}
                    >
                      <RotateCcw /> {t('Reabrir (corregir)')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
  )

  const dialogs = (
    <>
      {dialog === 'finish' && (
        <FinishLessonDialog lesson={lesson} timezone={tz} open onOpenChange={(o) => !o && setDialog(null)} />
      )}
      {dialog === 'pay' && (
        <PaymentDialog
          student={s}
          timezone={tz}
          suggestedCents={lesson.charge?.open_cents || undefined}
          open
          onOpenChange={(o) => !o && setDialog(null)}
        />
      )}
      {dialog === 'wa' && (
        <WhatsAppDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          student={s}
          lessonId={lesson.id}
          templates={data.templates}
          vars={waVars}
          defaultTemplate={waTemplate}
        />
      )}
      {(dialog === 'edit' || dialog === 'duplicate') && (
        <LessonFormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          mode={dialog}
          initial={{
            id: lesson.id,
            studentId: s.id,
            startsAt: lesson.starts_at,
            durationMin: lesson.duration_min,
            priceCents: lesson.price_cents,
            lessonType: lesson.lesson_type,
            meetingUrl: lesson.meeting_url,
            notes: lesson.notes,
            seriesId: lesson.series_id,
          }}
          students={data.students}
          timezone={tz}
          defaults={data.defaults}
        />
      )}
      {dialog === 'cancel' && (
        <Sheet open onOpenChange={(o) => !o && setDialog(null)} title='Cancelar clase' description={`${studentName(s)} · ${formatDayLong(parts.date, lang)} ${parts.time}`}>
          <div className='space-y-3'>
            <Field label='Motivo (opcional)' htmlFor='cancel-reason'>
              <Input id='cancel-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={500} />
            </Field>
            {lesson.series_id && (
              <div className='space-y-1'>
                {(
                  [
                    ['single', 'Sólo esta clase'],
                    ['series', 'Esta y todas las siguientes (fin de la serie)'],
                  ] as const
                ).map(([v, label]) => (
                  <label key={v} className='flex items-center gap-2 text-sm min-h-[40px]'>
                    <input type='radio' name='cancel-scope' checked={cancelScope === v} onChange={() => setCancelScope(v)} />
                    {t(label)}
                  </label>
                ))}
              </div>
            )}
            <p className='text-xs text-muted-foreground'>{t('No se genera ningún cargo. Después podrás avisar por WhatsApp.')}</p>
            <Button variant='destructive' className='w-full h-11 rounded-full' onClick={doCancel} disabled={pending}>
              {pending && <Loader2 className='animate-spin' />} {t('Cancelar clase')}
            </Button>
          </div>
        </Sheet>
      )}
      {dialog === 'reopen' && (
        <Sheet open onOpenChange={(o) => !o && setDialog(null)} title='Reabrir clase' description='Para corregir una finalización hecha por error.'>
          <div className='space-y-3'>
            <p className='text-sm text-muted-foreground'>
              {t(
                'El cargo de la clase se anulará (queda registrado), la sesión de bono se devolverá y cualquier pago quedará como saldo a favor.',
              )}
            </p>
            <Field label='Motivo' htmlFor='reopen-reason'>
              <Input id='reopen-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={500} />
            </Field>
            <Button className='w-full h-11 rounded-full' onClick={doReopen} disabled={pending || reason.trim().length < 3}>
              {pending && <Loader2 className='animate-spin' />} {t('Reabrir')}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  )

  if (variant === 'popover') {
    const end = formatTime(new Date(new Date(lesson.starts_at).getTime() + lesson.duration_min * 60_000).toISOString(), tz)
    const initials = `${s.first_name.charAt(0)}${s.last_name?.charAt(0) ?? ''}`.toUpperCase()
    const iconBtn = 'h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground'
    const row = 'flex items-start gap-3'
    const rowIcon = 'mt-[3px] h-4 w-4 shrink-0 text-muted-foreground'
    return (
      <article
        className={cn('text-sm', lesson.status === 'cancelled' && '[&_[data-dim]]:opacity-60')}
        aria-label={t('Clase de {name} a las {time}', { name: studentName(s), time: formatTime(lesson.starts_at, tz) })}
      >
        {/* Cabecera: día y, a la derecha, editar · más · cerrar. */}
        <div className='flex items-center gap-1 pl-5 pr-3 pt-3'>
          <p className='min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground first-letter:uppercase'>
            {formatDayLong(parts.date, lang)}
          </p>
          {isOpen && (
            <Button variant='ghost' size='icon' className={iconBtn} aria-label={t('Reprogramar / editar')} title={t('Reprogramar / editar')} onClick={() => setDialog('edit')}>
              <Pencil />
            </Button>
          )}
          {menu(iconBtn)}
          {onClose && (
            <Button variant='ghost' size='icon' className={iconBtn} aria-label={t('Cerrar')} onClick={onClose}>
              <X />
            </Button>
          )}
        </div>

        {/* Quién y cuándo. */}
        <div className='flex items-center gap-3 px-5 pt-1' data-dim>
          <span aria-hidden className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-semibold', studentBlockClass(s))}>
            {initials}
          </span>
          <div className='min-w-0'>
            <Link href={links.student(s.id)} scroll={false} onClick={onClose} className='block truncate text-lg font-semibold leading-tight hover:underline'>
              {studentName(s)}
            </Link>
            <p className='truncate text-muted-foreground'>
              <span className='tabular font-medium text-foreground'>
                {formatTime(lesson.starts_at, tz)} – {end}
              </span>{' '}
              · {lesson.duration_min} min · {lesson.lesson_type}
            </p>
          </div>
        </div>

        {/* Estado y dinero, una línea cada uno. */}
        <div className='mt-4 space-y-2.5 px-5'>
          <div className={row}>
            <CircleDot className={rowIcon} aria-hidden />
            <div className='flex flex-wrap gap-1.5'>
              <StatusPill tone={status.tone}>{status.label}</StatusPill>
              {isOpen && <StatusPill tone={CONFIRM_TONE[lesson.confirmation_status]}>{CONFIRMATION_LABEL[lesson.confirmation_status]}</StatusPill>}
              {lesson.attendance && (
                <StatusPill tone={ATTENDANCE_TONE[lesson.attendance.state]}>{attendanceText(lesson.attendance, t)}</StatusPill>
              )}
              {schoolPill}
            </div>
          </div>
          <div className={row}>
            <Euro className={rowIcon} aria-hidden />
            <div className='flex flex-wrap items-center gap-x-2 gap-y-1.5'>
              <span className='tabular text-base font-semibold leading-6'>{formatCents(lesson.price_cents)}</span>
              {lesson.status !== 'cancelled' && <StatusPill tone={pay.tone}>{pay.label}</StatusPill>}
              {s.balance_cents > 0 && <StatusPill tone='warning'>{t('Debe {amount}', { amount: formatCents(s.balance_cents) })}</StatusPill>}
            </div>
          </div>
          {isOpen && meetingUrl && (
            <div className={row}>
              <Video className={rowIcon} aria-hidden />
              <a
                href={meetingUrl}
                target='_blank'
                rel='noopener noreferrer'
                className='inline-flex min-w-0 items-center gap-1 py-0.5 font-medium text-primary hover:underline'
              >
                <span className='truncate'>{t('Entrar en {name}', { name: t(meetingName(meetingUrl)) })}</span>
                <ExternalLink className='h-3.5 w-3.5 shrink-0' aria-hidden />
              </a>
            </div>
          )}
          {lesson.notes && (
            <div className={row}>
              <StickyNote className={rowIcon} aria-hidden />
              <p className='line-clamp-3 text-muted-foreground'>{lesson.notes}</p>
            </div>
          )}
        </div>

        {/* Acciones: la principal, ancha y a la izquierda. */}
        {lesson.status !== 'cancelled' && (
          <div className='mt-4 flex gap-2 px-5'>
            {isOpen && (
              <Button className='h-10 flex-1 rounded-full' onClick={() => setDialog('finish')}>
                <Check aria-hidden /> {t('Finalizar')}
              </Button>
            )}
            {owes && (
              <Button className='h-10 flex-1 rounded-full' onClick={() => setDialog('pay')}>
                <Euro aria-hidden /> {t('Cobrar {amount}', { amount: formatCents(lesson.charge!.open_cents) })}
              </Button>
            )}
            {isDone && !owes && (
              <Button variant='outline' className='h-10 flex-1 rounded-full' onClick={() => setDialog('pay')}>
                <Euro aria-hidden /> {t('Pago')}
              </Button>
            )}
            <Button
              variant='outline'
              className='h-10 rounded-full'
              onClick={() => openWa(isDone ? (owes ? 'payment_pending' : 'payment_received') : 'reminder')}
              aria-label={t('Mensaje a {name}', { name: s.first_name })}
            >
              <MessageCircle aria-hidden /> {t('Mensaje')}
            </Button>
          </div>
        )}

        {/* Pie: todo lo demás del alumno. */}
        <Link
          href={links.student(s.id)}
          scroll={false}
          onClick={onClose}
          className='mt-4 flex items-center gap-2 rounded-b-2xl border-t bg-muted/40 px-5 py-3 font-medium hover:bg-muted'
        >
          <User className='h-4 w-4 text-muted-foreground' aria-hidden />
          <span className='min-w-0 flex-1 truncate'>{t('Ver todo sobre {name}', { name: s.first_name })}</span>
          <ChevronRight className='h-4 w-4 text-muted-foreground' aria-hidden />
        </Link>

        {dialogs}
      </article>
    )
  }


  return (
    <article
      className={cn(
        'rounded-xl border bg-white p-3 sm:p-4',
        highlight && 'ring-2 ring-primary/40 border-primary/40',
        lesson.status === 'cancelled' && 'opacity-60',
      )}
      aria-label={t('Clase de {name} a las {time}', { name: studentName(s), time: formatTime(lesson.starts_at, tz) })}
    >
      <div className='flex gap-3'>
        <div className='w-14 shrink-0 text-center'>
          <p className='text-lg font-semibold tabular leading-tight'>{formatTime(lesson.starts_at, tz)}</p>
          <p className='text-xs text-muted-foreground'>{lesson.duration_min} min</p>
        </div>
        <div className='min-w-0 flex-1'>
          <div className='flex items-start justify-between gap-2'>
            <div className='min-w-0'>
              <Link href={links.student(s.id)} scroll={false} className='font-semibold hover:underline truncate block'>
                {studentName(s)}
              </Link>
              <p className='text-sm text-muted-foreground truncate'>
                {lesson.lesson_type} · <span className='tabular'>{formatCents(lesson.price_cents)}</span>
              </p>
            </div>
            {menu('h-9 w-9 -mr-1 shrink-0')}
          </div>

          <div className='mt-2 flex flex-wrap gap-1.5'>
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
            {isOpen && (
              <StatusPill tone={CONFIRM_TONE[lesson.confirmation_status]}>
                {CONFIRMATION_LABEL[lesson.confirmation_status]}
              </StatusPill>
            )}
            {lesson.status !== 'cancelled' && <StatusPill tone={pay.tone}>{pay.label}</StatusPill>}
            {lesson.attendance && (
              <StatusPill tone={ATTENDANCE_TONE[lesson.attendance.state]}>{attendanceText(lesson.attendance, t)}</StatusPill>
            )}
            {schoolPill}
            {s.balance_cents > 0 && !compact && (
              <StatusPill tone='warning'>{t('Debe {amount}', { amount: formatCents(s.balance_cents) })}</StatusPill>
            )}
          </div>

          {!compact && lesson.status !== 'cancelled' && (
            <div className='mt-3 flex flex-wrap gap-2'>
              {isOpen && (
                <Button size='sm' className='h-10 rounded-full px-4' onClick={() => setDialog('finish')}>
                  <Check aria-hidden /> {t('Finalizar')}
                </Button>
              )}
              {owes && (
                <Button size='sm' className='h-10 rounded-full px-4' onClick={() => setDialog('pay')}>
                  <Euro aria-hidden /> {t('Cobrar {amount}', { amount: formatCents(lesson.charge!.open_cents) })}
                </Button>
              )}
              {isDone && !owes && (
                <Button size='sm' variant='outline' className='h-10 rounded-full' onClick={() => setDialog('pay')}>
                  <Euro aria-hidden /> {t('Pago')}
                </Button>
              )}
              <Button
                size='sm'
                variant='outline'
                className='h-10 rounded-full'
                onClick={() => openWa(isDone ? (owes ? 'payment_pending' : 'payment_received') : 'reminder')}
                aria-label={t('Mensaje a {name}', { name: s.first_name })}
              >
                <MessageCircle aria-hidden /> <span className='hidden sm:inline'>{t('Mensaje')}</span>
              </Button>
              {isOpen && meetingUrl && (
                <Button size='sm' variant='outline' className='h-10 rounded-full' asChild>
                  <a href={meetingUrl} target='_blank' rel='noopener noreferrer' aria-label={t('Entrar en {name}', { name: t(meetingName(meetingUrl)) })}>
                    <Video aria-hidden /> {t(meetingName(meetingUrl))}
                  </a>
                </Button>
              )}
            </div>
          )}
          {lesson.notes && !compact && <p className='mt-2 text-sm text-muted-foreground line-clamp-2'>
              <span className='font-medium'>{t('Notas:')}</span> {lesson.notes}
            </p>}
        </div>
      </div>

      {dialogs}
    </article>
  )
}
