'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { finishLessonAction } from '@/app/admin/actions/lessons'
import { FINISH_OPTIONS, studentName, type FinishOption } from '@/lib/admin/labels'
import { defaultFinishOption } from '@/lib/admin/lesson-logic'
import { formatCents } from '@/lib/admin/money'
import { formatDateTime, formatDayLong, zonedParts } from '@/lib/admin/dates'
import type { LessonView } from '@/lib/admin/queries'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { WhatsAppDialog } from './whatsapp-dialog'
import { Field, MoneyInput, newIdempotencyKey, Notice, Sheet } from './ui'
import { useServerAction } from './use-server-action'

const WARNING_TEXT: Record<string, string> = {
  already_paid: 'La clase ya estaba pagada: no se ha registrado un segundo pago.',
  insufficient_credit: 'El saldo a favor no cubría toda la clase: queda una parte pendiente.',
  charge_already_existed: 'La clase ya tenía un cargo: no se ha duplicado.',
  package_already_consumed: 'Esta clase ya había descontado una sesión del bono.',
  already_completed: 'La clase ya estaba finalizada; no se ha cambiado nada.',
}

/** Opciones en las que el dinero se recibe al finalizar. */
const RECEIVED_NOW: FinishOption[] = ['bizum', 'cash', 'transfer']

export function FinishLessonDialog({
  lesson,
  timezone,
  open,
  onOpenChange,
}: {
  lesson: LessonView
  timezone: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, lang } = useI18n()
  const s = lesson.student
  const initialOption = useMemo(
    () =>
      defaultFinishOption({
        billingMode: s.billing_mode,
        preferredMethod: s.preferred_payment_method,
        priceCents: lesson.price_cents,
        creditCents: s.credit_cents,
        packageSessionsRemaining: s.package_remaining,
      }),
    [s, lesson.price_cents],
  )
  const [option, setOption] = useState<FinishOption>(initialOption)
  const [duration, setDuration] = useState(lesson.duration_min)
  const [price, setPrice] = useState<number | null>(lesson.price_cents)
  const [notes, setNotes] = useState('')
  const keyRef = useRef(newIdempotencyKey())
  const { run, pending } = useServerAction()
  const data = useAdminData()
  // Si se ha cobrado en el momento: importe, para ofrecer la confirmación al alumno.
  const [paid, setPaid] = useState<number | null>(null)

  // Al abrir: valores habituales precargados y nueva clave de idempotencia.
  useEffect(() => {
    if (open) {
      setOption(initialOption)
      setDuration(lesson.duration_min)
      setPrice(lesson.price_cents)
      setNotes('')
      setPaid(null)
      keyRef.current = newIdempotencyKey()
    }
  }, [open, initialOption, lesson.duration_min, lesson.price_cents])

  const chargesMoney = !['monthly', 'package', 'free'].includes(option)
  const hints: string[] = []
  if (s.credit_cents > 0) hints.push(t('Tiene {amount} a favor.', { amount: formatCents(s.credit_cents) }))
  if (s.balance_cents > 0) hints.push(t('Debe {amount} de antes.', { amount: formatCents(s.balance_cents) }))
  if (s.billing_mode === 'package') hints.push(t('Bono: {n} sesiones disponibles.', { n: s.package_remaining }))

  async function submit() {
    if (price === null) return
    const r = await run(
      () =>
        finishLessonAction({
          lessonId: lesson.id,
          option,
          durationMin: duration,
          priceCents: price,
          notes: notes || null,
          idempotencyKey: keyRef.current,
        }),
      {
        success: (res) => {
          if (!res.ok) return null
          const extra = res.warnings
            .map((w) => WARNING_TEXT[w])
            .filter(Boolean)
            .map((w) => t(w))
            .join(' ')
          const tail =
            res.sessionsRemaining !== null && res.sessionsRemaining !== undefined
              ? ` ${t('Quedan {n} sesiones de bono.', { n: res.sessionsRemaining })}`
              : res.openCents > 0
                ? ` ${t('Pendiente: {amount}.', { amount: formatCents(res.openCents) })}`
                : ''
          return `${t('Clase de {name} finalizada.', { name: s.first_name })}${tail} ${extra}`.trim()
        },
      },
    )
    if (!r?.ok) return
    const received = RECEIVED_NOW.includes(option) && price > 0 && r.openCents === 0
    if (received && (s.phone || s.email)) setPaid(price)
    else onOpenChange(false)
  }

  if (paid !== null) {
    const parts = zonedParts(lesson.starts_at, timezone)
    return (
      <WhatsAppDialog
        open={open}
        onOpenChange={onOpenChange}
        student={s}
        lessonId={lesson.id}
        templates={data.templates}
        vars={{ nombre: s.first_name, importe: formatCents(paid), fecha: formatDayLong(parts.date), hora: parts.time }}
        defaultTemplate='payment_received'
        intro={t('Clase finalizada y {amount} cobrados. ¿Le mandas la confirmación?', { amount: formatCents(paid) })}
      />
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      title={t('Finalizar clase')}
      description={`${studentName(s)} · ${formatDateTime(lesson.starts_at, timezone, lang)}`}
    >
      <div className='space-y-4'>
        {lesson.attendance?.state === 'absent' && (
          <Notice>
            {t('Según la videollamada, {name} no se conectó a su sala. Compruébalo antes de cobrar.', { name: s.first_name })}
          </Notice>
        )}
        {lesson.attendance && lesson.attendance.state !== 'absent' && (
          <Notice tone='info'>
            {t('Según la videollamada, {name} se conectó {min} min.', { name: s.first_name, min: lesson.attendance.minutes })}
          </Notice>
        )}
        <fieldset>
          <legend className='text-sm font-medium mb-2'>{t('Cobro')}</legend>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-2' role='radiogroup'>
            {FINISH_OPTIONS.map((o) => {
              const disabled = o.value === 'package' && s.package_remaining <= 0
              return (
                <label
                  key={o.value}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm cursor-pointer min-h-[44px]',
                    option === o.value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-white',
                    disabled && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  <input
                    type='radio'
                    name='finish-option'
                    value={o.value}
                    checked={option === o.value}
                    disabled={disabled}
                    onChange={() => setOption(o.value)}
                    className='accent-[hsl(var(--primary))]'
                  />
                  {t(o.label)}
                  {o.value === 'package' && <span className='ml-auto text-xs text-muted-foreground'>{s.package_remaining}</span>}
                </label>
              )
            })}
          </div>
        </fieldset>

        {hints.length > 0 && <Notice tone='info'>{hints.join(' ')}</Notice>}
        {option === 'prepaid' && s.credit_cents < (price ?? 0) && (
          <Notice>
            {t('El saldo a favor ({amount}) no cubre la clase; el resto quedará pendiente.', { amount: formatCents(s.credit_cents) })}
          </Notice>
        )}

        <div className='grid grid-cols-2 gap-3'>
          <Field label='Duración (min)' htmlFor='finish-duration'>
            <input
              id='finish-duration'
              type='number'
              inputMode='numeric'
              min={5}
              max={600}
              step={5}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className='flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm tabular'
            />
          </Field>
          <Field label='Importe' htmlFor='finish-price'>
            <MoneyInput id='finish-price' valueCents={price} onChange={setPrice} disabled={!chargesMoney} />
          </Field>
        </div>

        <Field label='Notas de la clase (opcional)' htmlFor='finish-notes'>
          <Textarea
            id='finish-notes'
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder={t('Qué habéis trabajado, deberes…')}
          />
        </Field>

        <div className='flex flex-col-reverse sm:flex-row gap-2 pt-1'>
          <Button variant='outline' className='h-11 rounded-full sm:flex-1' onClick={() => onOpenChange(false)} disabled={pending}>
            {t('Cancelar')}
          </Button>
          <Button
            className='h-12 rounded-full sm:flex-1 text-base'
            onClick={submit}
            disabled={pending || price === null || duration < 5 || duration > 600}
          >
            {pending && <Loader2 className='animate-spin' aria-hidden />}
            {t('Confirmar')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
